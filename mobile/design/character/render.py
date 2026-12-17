"""
Draws the KANAKKU officer. Usage: python render.py man|woman folder pose[:size] [pose[:size] ...]
Ask for all the poses at once: preparing the model takes minutes, each pose after that far less.
"""
import base64, io, os, re, subprocess, sys, tempfile
from PIL import Image

EDGE = r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
SMOOTH = 2
here = os.path.dirname(os.path.abspath(__file__))
who, folder = sys.argv[1:3]
jobs = [(job.split(":") + ["0.8"])[:2] for job in sys.argv[3:]]
asked = ",".join(f"{pose}:{float(size) * SMOOTH}" for pose, size in jobs)
url = "file:///" + os.path.join(here, "character.html").replace("\\", "/") + f"?who={who}&pose={asked}"
with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as profile:
    page = subprocess.run(
        [EDGE, "--headless=new", "--enable-gpu", "--ignore-gpu-blocklist", "--disable-gpu-watchdog",
         f"--user-data-dir={profile}", "--no-first-run", "--dump-dom", url],
        capture_output=True, timeout=3000).stdout.decode("utf8", "ignore")
found = re.findall(r"data:image/png;base64,([A-Za-z0-9+/=]+)", page)
for (pose, _), data in zip(jobs, found):
    image = Image.open(io.BytesIO(base64.b64decode(data))).convert("RGBA").convert("RGBa")
    image = image.resize((image.width // SMOOTH, image.height // SMOOTH), Image.LANCZOS).convert("RGBA")
    image = image.crop(image.getbbox())
    image.save(os.path.join(folder, pose + ".webp"), quality=90, method=6)
    print(pose, image.size)
if len(found) < len(jobs):
    sys.exit(page[-2000:])
