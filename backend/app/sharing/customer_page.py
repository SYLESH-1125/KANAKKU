"""The small page a customer opens from the worker's link. Plain HTML, no scripts.

One cookie marks the device, so one phone answering for many customers can be seen. The server
keeps only a code made from it, and from the mobile number, never the values themselves.
"""

from datetime import date
from html import escape

WORDS = {
    "en": {
        "title": "Please check this payment",
        "from": "{name} asks you to confirm this work and payment.",
        "someone": "A worker you paid",
        "work": "Work",
        "date": "Date",
        "customer": "Customer",
        "done": "Is the work completed?",
        "right": "Is this the agreed amount?",
        "paid": "Have you paid?",
        "much": "How much did you pay? (₹)",
        "yes": "Yes",
        "no": "No",
        "phone": "Your mobile number",
        "note": "Your answers are kept with {name}'s record and can be seen by people they share it with."
        " Your number only shows that the answer came from someone other than {name}. It is not"
        " kept or shown, only a code made from it. We never ask for a PIN, OTP or bank details.",
        "send": "Confirm my answers",
        "missing": "Please answer every question. Write the amount like 500 or 500.50, and your"
        " 10-digit mobile number.",
        "own": "This must be answered by the customer, not by the worker. Please give the link to"
        " the customer.",
        "thanks": "Thank you",
        "saved": "Your answers are saved. You can close this page.",
        "gone": "This link no longer works",
        "why": "It was already answered, is too old, or the details changed. Ask for a new link.",
    },
    "ta": {
        "title": "இந்தப் பணத்தைச் சரிபாருங்கள்",
        "from": "இந்த வேலையையும் பணத்தையும் உறுதி செய்யுமாறு {name} கேட்கிறார்.",
        "someone": "நீங்கள் பணம் கொடுத்த தொழிலாளர்",
        "work": "வேலை",
        "date": "தேதி",
        "customer": "வாடிக்கையாளர்",
        "done": "வேலை முடிந்ததா?",
        "right": "இது பேசிய தொகையா?",
        "paid": "பணம் கொடுத்துவிட்டீர்களா?",
        "much": "எவ்வளவு கொடுத்தீர்கள்? (₹)",
        "yes": "ஆம்",
        "no": "இல்லை",
        "phone": "உங்கள் மொபைல் எண்",
        "note": "உங்கள் பதில்கள் {name} பதிவுடன் வைக்கப்படும்; அவர் பகிர்பவர்களும் பார்க்கலாம்."
        " பதில் {name} அல்லாத ஒருவரிடமிருந்து வந்தது என்பதைக் காட்ட மட்டுமே உங்கள் எண்."
        " அது சேமிக்கப்படாது, காட்டப்படாது. PIN, OTP, வங்கி விவரங்களை நாங்கள் ஒருபோதும் கேட்பதில்லை.",
        "send": "என் பதில்களை உறுதி செய்",
        "missing": "எல்லாக் கேள்விகளுக்கும் பதிலளியுங்கள். தொகையை 500 அல்லது 500.50 போல எழுதுங்கள்;"
        " உங்கள் 10 இலக்க மொபைல் எண்ணையும் எழுதுங்கள்.",
        "own": "இதற்கு வாடிக்கையாளர்தான் பதிலளிக்க வேண்டும், தொழிலாளர் அல்ல. இணைப்பை வாடிக்கையாளரிடம் கொடுங்கள்.",
        "thanks": "நன்றி",
        "saved": "உங்கள் பதில்கள் சேமிக்கப்பட்டன. இந்தப் பக்கத்தை மூடலாம்.",
        "gone": "இந்த இணைப்பு இனி இயங்காது",
        "why": "ஏற்கெனவே பதிலளிக்கப்பட்டது, பழையது, அல்லது விவரங்கள் மாறிவிட்டன. புதிய இணைப்பைக் கேளுங்கள்.",
    },
    "hi": {
        "title": "कृपया यह भुगतान जाँचें",
        "from": "{name} आपसे इस काम और भुगतान की पुष्टि चाहते हैं।",
        "someone": "जिस कामगार को आपने पैसे दिए",
        "work": "काम",
        "date": "तारीख",
        "customer": "ग्राहक",
        "done": "क्या काम पूरा हुआ?",
        "right": "क्या यही रकम तय हुई थी?",
        "paid": "क्या आपने पैसे दे दिए?",
        "much": "आपने कितने पैसे दिए? (₹)",
        "yes": "हाँ",
        "no": "नहीं",
        "phone": "आपका मोबाइल नंबर",
        "note": "आपके जवाब {name} के रिकॉर्ड के साथ रखे जाएँगे और जिन्हें वे भेजें वे देख सकेंगे।"
        " आपका नंबर सिर्फ़ यह दिखाता है कि जवाब {name} के अलावा किसी और ने दिया। यह न रखा जाता है,"
        " न दिखाया जाता है। हम कभी PIN, OTP या बैंक जानकारी नहीं माँगते।",
        "send": "मेरे जवाबों की पुष्टि करें",
        "missing": "कृपया हर सवाल का जवाब दें। रकम 500 या 500.50 की तरह लिखें, और अपना"
        " 10 अंकों का मोबाइल नंबर।",
        "own": "इसका जवाब ग्राहक को देना है, कामगार को नहीं। कृपया लिंक ग्राहक को दें।",
        "thanks": "धन्यवाद",
        "saved": "आपके जवाब सेव हो गए। आप यह पेज बंद कर सकते हैं।",
        "gone": "यह लिंक अब काम नहीं करता",
        "why": "इसका जवाब दिया जा चुका है, यह पुराना है, या जानकारी बदल गई है। नया लिंक माँगें।",
    },
}

STYLE = """
*{box-sizing:border-box}
body{margin:0 auto;max-width:34rem;padding:24px 16px 48px;background:#F1F6FF;color:#131B2E;
font:18px/1.6 system-ui,sans-serif}
h1{font-size:26px;line-height:1.4;margin:0 0 8px}
.brand{color:#1F5FE0;font-weight:700;margin:0 0 16px}
.amount{font-size:40px;font-weight:700;margin:16px 0 0}
dl{margin:16px 0}dt{color:#4A5672;font-size:15px}
dd{margin:0 0 8px;padding-bottom:8px;border-bottom:1px solid #D5E0F3;overflow-wrap:anywhere}
fieldset{border:0;margin:0 0 20px;padding:0}legend,label.q{font-weight:600;padding:0}
.choice{display:inline-flex;align-items:center;gap:8px;min-height:48px;margin:8px 8px 0 0;
padding:0 20px 0 16px;background:#fff;border:1.5px solid #D5E0F3;border-radius:14px}
input[type=radio]{width:22px;height:22px;accent-color:#1F5FE0}
input[type=text],input[type=tel]{display:block;width:100%;min-height:56px;margin-top:8px;padding:0 16px;
font-size:24px;border:1.5px solid #66728C;border-radius:14px}
button{width:100%;min-height:56px;border:0;border-radius:99px;background:#1F5FE0;color:#fff;
font-size:18px;font-weight:600}
.note{color:#4A5672;font-size:15px}.problem{color:#C8322D;font-weight:600}
"""


def rupees(paise: int) -> str:
    """Indian grouping, the same as in the app: ₹1,00,000 and ₹45.50."""
    whole, part = divmod(paise, 100)
    digits = str(whole)
    head, tail = digits[:-3], digits[-3:]
    groups = []
    while head:
        groups.insert(0, head[-2:])
        head = head[:-2]
    return "₹" + ",".join([*groups, tail]) + (f".{part:02}" if part else "")


def _page(language: str, title: str, body: str) -> str:
    return (
        f'<!DOCTYPE html><html lang="{language}"><head><meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width,initial-scale=1">'
        f'<meta name="robots" content="noindex"><title>{escape(title)}</title>'
        f'<style>{STYLE}</style></head><body><p class="brand">KANAKKU</p>{body}</body></html>'
    )


def _question(words: dict[str, str], name: str, text: str) -> str:
    choices = "".join(
        f'<label class="choice"><input type="radio" name="{name}" value="{value}" required>'
        f"{escape(words[value])}</label>"
        for value in ("yes", "no")
    )
    return f"<fieldset><legend>{escape(text)}</legend>{choices}</fieldset>"


def question_page(
    language: str,
    *,
    worker: str,
    customer: str | None,
    work: str,
    day: date,
    amount_paise: int,
    problem: str | None = None,
) -> str:
    words = WORDS[language]
    worker = worker or words["someone"]
    rows = [(words["work"], work), (words["date"], day.strftime("%d-%m-%Y"))]
    if customer:
        rows.append((words["customer"], customer))
    details = "".join(f"<dt>{escape(a)}</dt><dd>{escape(b)}</dd>" for a, b in rows)
    warning = f'<p class="problem" role="alert">{escape(words[problem])}</p>' if problem else ""
    body = (
        f"<h1>{escape(words['title'])}</h1><p>{escape(words['from'].format(name=worker))}</p>"
        f'<p class="amount">{rupees(amount_paise)}</p><dl>{details}</dl>{warning}'
        '<form method="post">'
        + _question(words, "work_done", words["done"])
        + _question(words, "amount_right", words["right"])
        + _question(words, "paid", words["paid"])
        + f'<fieldset><label class="q">{escape(words["much"])}'
        '<input type="text" name="amount" inputmode="decimal" maxlength="16" autocomplete="off">'
        f'</label></fieldset><fieldset><label class="q">{escape(words["phone"])}'
        '<input type="tel" name="phone" inputmode="tel" maxlength="16" autocomplete="tel">'
        f'</label></fieldset><p class="note">{escape(words["note"].format(name=worker))}</p>'
        f'<button type="submit">{escape(words["send"])}</button></form>'
    )
    return _page(language, words["title"], body)


def message_page(language: str, title: str, text: str) -> str:
    words = WORDS[language]
    body = f"<h1>{escape(words[title])}</h1><p>{escape(words[text])}</p>"
    return _page(language, words[title], body)
