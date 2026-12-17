"""Opens an uploaded receipt and reads its text on this computer. Nothing is kept or sent on."""

import io
import os
import threading
import warnings
from functools import lru_cache

import numpy
import pypdfium2
from PIL import Image, ImageOps

from app.ingestion.documents.receipt_parser import Line

MAX_BYTES = 10_000_000
MAX_PIXELS = 40_000_000
MAX_PAGES = 3
LONGEST_SIDE = 2400

# The PDF and text reading libraries are not safe to use from two requests at once.
_reading = threading.Lock()


class UnreadableFile(ValueError):
    pass


class TooManyPages(ValueError):
    pass


class ReaderBusy(RuntimeError):
    pass


def read_lines(data: bytes) -> list[Line]:
    if not _reading.acquire(timeout=20):
        raise ReaderBusy
    try:
        if data.startswith(b"%PDF-"):
            return _read_pdf(data)
        return _read_picture(_open_picture(data))
    finally:
        _reading.release()


def _open_picture(data: bytes) -> Image.Image:
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            picture = Image.open(io.BytesIO(data), formats=("PNG", "JPEG", "WEBP"))
            if picture.width * picture.height > MAX_PIXELS:
                raise UnreadableFile
            picture.load()
            return ImageOps.exif_transpose(picture).convert("RGB")
    except (OSError, SyntaxError, ValueError, Image.DecompressionBombError, Warning) as error:
        raise UnreadableFile from error


def _read_pdf(data: bytes) -> list[Line]:
    try:
        document = pypdfium2.PdfDocument(data)
    except pypdfium2.PdfiumError as error:
        raise UnreadableFile from error
    try:
        if len(document) > MAX_PAGES:
            raise TooManyPages
        lines: list[Line] = []
        for page in document:
            text = page.get_textpage().get_text_range()
            if text.strip():
                lines += [Line(line) for line in text.splitlines() if line.strip()]
            else:
                # A scanned page: it has a picture but no text. The scale keeps its size in bounds.
                scale = min(3, LONGEST_SIDE / max(page.get_size()))
                lines += _read_picture(page.render(scale=scale).to_pil().convert("RGB"))
        return lines
    except pypdfium2.PdfiumError as error:
        raise UnreadableFile from error
    finally:
        document.close()


@lru_cache(maxsize=1)
def _reader():
    from rapidocr import RapidOCR

    # Using every core makes the cores wait for each other: 4 read a receipt three times faster.
    threads = min(4, os.cpu_count() or 1)
    return RapidOCR(
        params={
            "Global.log_level": "warning",
            "EngineConfig.onnxruntime.intra_op_num_threads": threads,
            "EngineConfig.onnxruntime.inter_op_num_threads": 1,
        }
    )


def load_reader() -> None:
    """Loading takes a few seconds, so it starts with the server, not with the first receipt."""
    with _reading:
        _reader()


def _read_picture(picture: Image.Image) -> list[Line]:
    picture.thumbnail((LONGEST_SIDE, LONGEST_SIDE))
    result = _reader()(numpy.asarray(picture)[:, :, ::-1])
    if result.txts is None:
        return []
    return [
        Line(text, float(box[:, 1].max() - box[:, 1].min()))
        for text, box, score in zip(result.txts, result.boxes, result.scores, strict=True)
        if score >= 0.6
    ]
