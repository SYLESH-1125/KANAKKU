"""What KANAKKU says on WhatsApp, in the worker's language. Button titles stay within 20 letters
and list titles within 24, which is what WhatsApp allows."""

TEXTS: dict[str, dict[str, str]] = {
    "en": {
        "not_linked": (
            "This WhatsApp number is not linked to KANAKKU yet. In the app, open Profile, then "
            "WhatsApp, to link it."
        ),
        "linked": (
            "Your WhatsApp is now linked to KANAKKU.\n\nSend a payment as a message, like "
            '"500 blouse stitching from Lakshmi cash", or send a photo of a payment receipt. '
            "Nothing is saved until you check it and press Save."
        ),
        "link_failed": (
            "That code did not work. In the app, open Profile, then WhatsApp, for a new code. "
            "Send it from the same number you use to log in to KANAKKU."
        ),
        "unsupported": "Send a message or a photo of a receipt. Other kinds of messages are not read.",
        "photo_failed": (
            "This photo could not be read. Send a clearer screenshot of the receipt, or type the "
            "payment as a message."
        ),
        "busy": "Another receipt is being read. Send the photo again in a minute.",
        "photo_used": "This receipt is already saved in KANAKKU. Nothing new was added.",
        "failed_payment": (
            "This receipt shows a payment that failed or is still pending, so it was not saved."
        ),
        "ask_amount": "How much was it? Reply like: amount 500",
        "several_amounts": "I saw more than one amount. Reply with the right one, like: amount 500",
        "conflict_amount": (
            "The photo says {read} but your message says {said}. Reply with the right amount, "
            "like: amount {plain}"
        ),
        "conflict_date": (
            "The photo says {read} but your message says {said}. Reply with the right day, "
            "like: date {plain}"
        ),
        "ask_direction": "Did this money come to you, or did you pay it?",
        "came": "It came to me",
        "went": "I paid it",
        "ask_method": "How was it paid?",
        "ask_description": "What was it for? Reply like: for blouse stitching",
        "ask_kind": "What kind of money is this?",
        "choose": "Choose",
        "check": "Please check this payment:",
        "amount": "Amount",
        "day": "Day",
        "for": "For",
        "method": "Paid by",
        "person": "Person",
        "kind": "Kind",
        "part": "Part payment",
        "yes": "yes",
        "photo": "Receipt photo",
        "photo_kept": "kept with the record",
        "own_word": (
            "A message is your own word. It is not proof that money was paid; a receipt photo or "
            "your customer's answer makes a record stronger."
        ),
        "not_saved_yet": "Nothing is saved until you press Save.",
        "save": "Save",
        "change": "Change",
        "cancel": "Cancel",
        "change_help": (
            "To change something, reply with one of these:\namount 450\ndate 12/12\n"
            "for blouse stitching\nname Lakshmi\ncash / upi / bank\npart payment"
        ),
        "saved": "Saved as {id}. It will show in the app the next time the app syncs.",
        "saved_canonical": "Saved in your KANAKKU financial records. It will appear in the app after sync.",
        "stream_required": "Your draft is ready. Open KANAKKU → Home → Drafts to choose an occupation and review it. Nothing was saved yet.",
        "dropped": "Cancelled. Nothing was saved.",
        "replaced": "Your earlier payment was not saved, so it was cancelled. Checking the new one.",
        "nothing_open": (
            "There is nothing waiting to be saved. Send a payment as a message or a receipt photo."
        ),
        "not_understood": "I did not understand that.",
        "pending_header": "Open reported balances:",
        "no_pending": "There are no known open work balances in your KANAKKU records.",
        "unknown_person": "Customer not named",
        "amount_unknown": "Amount needs review",
        "receipts_header": "Reported work receipts in KANAKKU: {amount}. These are claims, not verified income.",
        "inbox_empty": "Your KANAKKU Inbox has no open actions.",
        "inbox_count": "Your KANAKKU Inbox has {count} open action(s). Open the app to review them.",
        "help": "Send a payment or expense to start a draft. Reply Save only after reviewing it. You can also send: pending, receipts, inbox, or cancel.",
        "transcript": "Transcript",
        "open_balance_choice": "{person} has an open work balance. Is this payment for that work or a new job?",
        "settle_open": "Pay balance",
        "new_work": "New work",
        "settlement_exceeds_balance": "This amount is greater than the selected open balance. Nothing was saved. Reply with the correct amount or record a new job.",
        "pending_not_receipt": "This sounds like money still owed or promised, not received. Nothing was saved. Record the work and pending balance in the KANAKKU app.",
        "CASH": "Cash",
        "UPI": "UPI",
        "BANK": "Bank",
        "OTHER": "Other",
        "WORK_INCOME": "Earned from work",
        "OTHER_INCOME": "Other income",
        "LOAN_RECEIVED": "Loan taken",
        "LOAN_REPAYMENT": "Loan payment",
        "PERSONAL_TRANSFER": "Family or friends",
        "REIMBURSEMENT": "Money returned to me",
        "BUSINESS_EXPENSE": "For my work",
        "HOUSEHOLD_EXPENSE": "For home",
    },
    "ta": {
        "not_linked": (
            "இந்த WhatsApp எண் இன்னும் KANAKKU உடன் இணைக்கப்படவில்லை. ஆப்பில் சுயவிவரம், பிறகு "
            "WhatsApp திறந்து இணைக்கவும்."
        ),
        "linked": (
            "உங்கள் WhatsApp இப்போது KANAKKU உடன் இணைக்கப்பட்டது.\n\n"
            '"500 ரவிக்கை தையல் from Lakshmi cash" போல ஒரு செய்தியாக அல்லது பணம் செலுத்திய ரசீதின் '
            "படமாக அனுப்புங்கள். நீங்கள் சரிபார்த்து சேமி அழுத்தும் வரை எதுவும் சேமிக்கப்படாது."
        ),
        "link_failed": (
            "அந்தக் குறியீடு வேலை செய்யவில்லை. ஆப்பில் சுயவிவரம், பிறகு WhatsApp திறந்து புதிய "
            "குறியீடு பெறுங்கள். KANAKKU-வில் உள்நுழையும் அதே எண்ணிலிருந்து அனுப்புங்கள்."
        ),
        "unsupported": "செய்தி அல்லது ரசீதின் படத்தை அனுப்புங்கள். மற்ற வகை செய்திகள் படிக்கப்படாது.",
        "photo_failed": (
            "இந்தப் படத்தைப் படிக்க முடியவில்லை. ரசீதின் தெளிவான ஸ்கிரீன்ஷாட் அனுப்புங்கள், அல்லது செய்தியாக எழுதுங்கள்."
        ),
        "busy": "வேறு ஒரு ரசீது படிக்கப்படுகிறது. ஒரு நிமிடம் கழித்து மீண்டும் அனுப்புங்கள்.",
        "photo_used": "இந்த ரசீது ஏற்கனவே KANAKKU-வில் உள்ளது. புதிதாக எதுவும் சேர்க்கப்படவில்லை.",
        "failed_payment": "இந்த ரசீதில் பணம் தோல்வியடைந்தது அல்லது நிலுவையில் உள்ளது, அதனால் சேமிக்கப்படவில்லை.",
        "ask_amount": "எவ்வளவு? இப்படி பதில் அனுப்புங்கள்: amount 500",
        "several_amounts": "ஒன்றுக்கு மேற்பட்ட தொகைகள் உள்ளன. சரியானதை அனுப்புங்கள்: amount 500",
        "conflict_amount": (
            "படத்தில் {read}, உங்கள் செய்தியில் {said}. சரியான தொகையை அனுப்புங்கள்: amount {plain}"
        ),
        "conflict_date": ("படத்தில் {read}, உங்கள் செய்தியில் {said}. சரியான நாளை அனுப்புங்கள்: date {plain}"),
        "ask_direction": "இந்தப் பணம் உங்களுக்கு வந்ததா, அல்லது நீங்கள் கொடுத்தீர்களா?",
        "came": "எனக்கு வந்தது",
        "went": "நான் கொடுத்தேன்",
        "ask_method": "எப்படி செலுத்தப்பட்டது?",
        "ask_description": "எதற்காக? இப்படி பதில் அனுப்புங்கள்: for ரவிக்கை தையல்",
        "ask_kind": "இது எந்த வகைப் பணம்?",
        "choose": "தேர்வு செய்க",
        "check": "இந்தப் பணத்தைச் சரிபாருங்கள்:",
        "amount": "தொகை",
        "day": "நாள்",
        "for": "எதற்கு",
        "method": "செலுத்திய முறை",
        "person": "நபர்",
        "kind": "வகை",
        "part": "பகுதிப் பணம்",
        "yes": "ஆம்",
        "photo": "ரசீது படம்",
        "photo_kept": "பதிவுடன் வைக்கப்படும்",
        "own_word": (
            "செய்தி உங்கள் சொந்த வார்த்தை மட்டுமே. பணம் கொடுக்கப்பட்டதற்கான சான்று அல்ல; ரசீது படமோ "
            "வாடிக்கையாளரின் பதிலோ பதிவை வலுவாக்கும்."
        ),
        "not_saved_yet": "சேமி அழுத்தும் வரை எதுவும் சேமிக்கப்படாது.",
        "save": "சேமி",
        "change": "மாற்று",
        "cancel": "ரத்து",
        "change_help": (
            "மாற்ற, இவற்றில் ஒன்றை அனுப்புங்கள்:\namount 450\ndate 12/12\nfor ரவிக்கை தையல்\n"
            "name Lakshmi\ncash / upi / bank\npart payment"
        ),
        "saved": "{id} ஆக சேமிக்கப்பட்டது. அடுத்த முறை ஆப் ஒத்திசைக்கும்போது தெரியும்.",
        "saved_canonical": "உங்கள் KANAKKU நிதிப் பதிவில் சேமிக்கப்பட்டது. ஒத்திசைவுக்குப் பிறகு ஆப்பில் தெரியும்.",
        "stream_required": "உங்கள் வரைவு தயார். தொழிலைத் தேர்ந்தெடுத்து சரிபார்க்க KANAKKU → முகப்பு → வரைவுகள் செல்லவும். இன்னும் சேமிக்கப்படவில்லை.",
        "dropped": "ரத்து செய்யப்பட்டது. எதுவும் சேமிக்கப்படவில்லை.",
        "replaced": "முந்தைய பணம் சேமிக்கப்படாததால் ரத்து செய்யப்பட்டது. புதியதைச் சரிபார்க்கிறேன்.",
        "nothing_open": "சேமிக்க எதுவும் காத்திருக்கவில்லை. செய்தியாக அல்லது ரசீது படமாக அனுப்புங்கள்.",
        "not_understood": "எனக்குப் புரியவில்லை.",
        "pending_header": "நிலுவையில் உள்ள பதிவான தொகைகள்:",
        "no_pending": "KANAKKU பதிவுகளில் நிலுவை வேலைத் தொகை இல்லை.",
        "unknown_person": "வாடிக்கையாளர் பெயர் இல்லை",
        "amount_unknown": "தொகையைச் சரிபார்க்க வேண்டும்",
        "receipts_header": "KANAKKU-வில் பதிவான வேலை வரவு: {amount}. இவை கோரிக்கைகள்; சரிபார்க்கப்பட்ட வருமானம் அல்ல.",
        "inbox_empty": "உங்கள் KANAKKU இன்பாக்ஸில் திறந்த நடவடிக்கை இல்லை.",
        "inbox_count": "உங்கள் KANAKKU இன்பாக்ஸில் {count} திறந்த நடவடிக்கை(கள்) உள்ளன. ஆப்பில் பார்க்கவும்.",
        "help": "வரவு அல்லது செலவை அனுப்பி வரைவைத் தொடங்குங்கள். சரிபார்த்த பிறகே சேமி அழுத்தவும். pending, receipts, inbox அல்லது cancel என்றும் அனுப்பலாம்.",
        "transcript": "குரல் உரை",
        "open_balance_choice": "{person}க்கு வேலைத் தொகை நிலுவையில் உள்ளது. இந்தப் பணம் அந்த வேலைக்கா அல்லது புதிய வேலைக்கா?",
        "settle_open": "நிலுவை செலுத்து",
        "new_work": "புதிய வேலை",
        "settlement_exceeds_balance": "இந்தத் தொகை தேர்ந்தெடுத்த நிலுவையை விட அதிகம். எதுவும் சேமிக்கப்படவில்லை. சரியான தொகையை அனுப்பவும் அல்லது புதிய வேலையாக பதிவு செய்யவும்.",
        "pending_not_receipt": "இது இன்னும் வராத அல்லது வாக்குறுதியான பணமாகத் தெரிகிறது; வரவு அல்ல. எதுவும் சேமிக்கப்படவில்லை. வேலையையும் நிலுவையையும் KANAKKU ஆப்பில் பதிவு செய்யுங்கள்.",
        "CASH": "ரொக்கம்",
        "UPI": "UPI",
        "BANK": "வங்கி",
        "OTHER": "வேறு",
        "WORK_INCOME": "வேலை வருமானம்",
        "OTHER_INCOME": "வேறு வருமானம்",
        "LOAN_RECEIVED": "வாங்கிய கடன்",
        "LOAN_REPAYMENT": "கடன் தவணை",
        "PERSONAL_TRANSFER": "குடும்பம் / நண்பர்கள்",
        "REIMBURSEMENT": "திரும்பி வந்த பணம்",
        "BUSINESS_EXPENSE": "என் வேலைக்காக",
        "HOUSEHOLD_EXPENSE": "வீட்டுக்காக",
    },
    "hi": {
        "not_linked": (
            "यह WhatsApp नंबर अभी KANAKKU से जुड़ा नहीं है। ऐप में प्रोफ़ाइल, फिर WhatsApp खोलकर इसे जोड़ें।"
        ),
        "linked": (
            "आपका WhatsApp अब KANAKKU से जुड़ गया है।\n\n"
            '"500 ब्लाउज़ सिलाई from Lakshmi cash" जैसा संदेश भेजें, या भुगतान की रसीद की फ़ोटो '
            "भेजें। जब तक आप जाँचकर सेव नहीं दबाते, कुछ भी सेव नहीं होता।"
        ),
        "link_failed": (
            "यह कोड काम नहीं किया। ऐप में प्रोफ़ाइल, फिर WhatsApp खोलकर नया कोड लें। उसी नंबर से "
            "भेजें जिससे आप KANAKKU में लॉग इन करते हैं।"
        ),
        "unsupported": "संदेश या रसीद की फ़ोटो भेजें। दूसरे तरह के संदेश पढ़े नहीं जाते।",
        "photo_failed": ("यह फ़ोटो पढ़ी नहीं जा सकी। रसीद का साफ़ स्क्रीनशॉट भेजें, या भुगतान संदेश में लिखें।"),
        "busy": "दूसरी रसीद पढ़ी जा रही है। एक मिनट बाद फ़ोटो फिर भेजें।",
        "photo_used": "यह रसीद पहले से KANAKKU में है। कुछ नया नहीं जोड़ा गया।",
        "failed_payment": "इस रसीद में भुगतान असफल या बाकी है, इसलिए सेव नहीं किया गया।",
        "ask_amount": "कितने का था? ऐसे जवाब दें: amount 500",
        "several_amounts": "एक से ज़्यादा रकम दिखी। सही रकम भेजें: amount 500",
        "conflict_amount": ("फ़ोटो में {read} है, पर आपके संदेश में {said}। सही रकम भेजें: amount {plain}"),
        "conflict_date": "फ़ोटो में {read} है, पर आपके संदेश में {said}। सही दिन भेजें: date {plain}",
        "ask_direction": "यह पैसा आपको मिला, या आपने दिया?",
        "came": "मुझे मिला",
        "went": "मैंने दिया",
        "ask_method": "भुगतान कैसे हुआ?",
        "ask_description": "किसलिए था? ऐसे जवाब दें: for ब्लाउज़ सिलाई",
        "ask_kind": "यह किस तरह का पैसा है?",
        "choose": "चुनें",
        "check": "कृपया यह भुगतान जाँचें:",
        "amount": "रकम",
        "day": "दिन",
        "for": "किसलिए",
        "method": "भुगतान का तरीका",
        "person": "व्यक्ति",
        "kind": "तरह",
        "part": "आंशिक भुगतान",
        "yes": "हाँ",
        "photo": "रसीद की फ़ोटो",
        "photo_kept": "रिकॉर्ड के साथ रखी जाएगी",
        "own_word": (
            "संदेश सिर्फ़ आपकी अपनी बात है। यह भुगतान का सबूत नहीं है; रसीद की फ़ोटो या ग्राहक का "
            "जवाब रिकॉर्ड को मज़बूत बनाता है।"
        ),
        "not_saved_yet": "जब तक आप सेव नहीं दबाते, कुछ सेव नहीं होता।",
        "save": "सेव",
        "change": "बदलें",
        "cancel": "रद्द",
        "change_help": (
            "बदलने के लिए इनमें से एक भेजें:\namount 450\ndate 12/12\nfor ब्लाउज़ सिलाई\n"
            "name Lakshmi\ncash / upi / bank\npart payment"
        ),
        "saved": "{id} के रूप में सेव हुआ। अगली बार ऐप सिंक होने पर दिखेगा।",
        "saved_canonical": "आपके KANAKKU वित्तीय रिकॉर्ड में सहेजा गया। सिंक के बाद ऐप में दिखेगा।",
        "stream_required": "आपका ड्राफ्ट तैयार है। व्यवसाय चुनकर जाँचने के लिए KANAKKU → होम → ड्राफ्ट खोलें। अभी सहेजा नहीं गया है।",
        "dropped": "रद्द किया गया। कुछ सेव नहीं हुआ।",
        "replaced": "आपका पिछला भुगतान सेव नहीं हुआ था, इसलिए रद्द किया गया। नया जाँच रहे हैं।",
        "nothing_open": "सेव करने के लिए कुछ बाकी नहीं है। भुगतान संदेश या रसीद की फ़ोटो भेजें।",
        "not_understood": "मुझे समझ नहीं आया।",
        "pending_header": "खुले दर्ज बकाया:",
        "no_pending": "आपके KANAKKU रिकॉर्ड में कोई खुला कार्य बकाया नहीं है।",
        "unknown_person": "ग्राहक का नाम नहीं दिया",
        "amount_unknown": "रकम की समीक्षा बाकी है",
        "receipts_header": "KANAKKU में दर्ज कार्य भुगतान: {amount}. ये दावे हैं, सत्यापित आय नहीं।",
        "inbox_empty": "आपके KANAKKU Inbox में कोई खुली कार्रवाई नहीं है।",
        "inbox_count": "आपके KANAKKU Inbox में {count} खुली कार्रवाई(याँ) हैं। ऐप में देखें।",
        "help": "आय या खर्च भेजकर ड्राफ्ट बनाएँ। जाँचने के बाद ही Save दबाएँ। pending, receipts, inbox या cancel भी भेज सकते हैं।",
        "transcript": "लिखित रूप",
        "open_balance_choice": "{person} का काम का बकाया है। यह भुगतान उसी काम के लिए है या नए काम के लिए?",
        "settle_open": "बकाया चुकाएँ",
        "new_work": "नया काम",
        "settlement_exceeds_balance": "यह रकम चुने हुए बकाये से अधिक है। कुछ सेव नहीं हुआ। सही रकम भेजें या नया काम दर्ज करें।",
        "pending_not_receipt": "यह रकम अभी बकाया या वादा की गई लगती है, मिली हुई नहीं। कुछ सेव नहीं हुआ। काम और बकाया KANAKKU ऐप में दर्ज करें।",
        "CASH": "नकद",
        "UPI": "UPI",
        "BANK": "बैंक",
        "OTHER": "दूसरा",
        "WORK_INCOME": "काम की कमाई",
        "OTHER_INCOME": "दूसरी आमदनी",
        "LOAN_RECEIVED": "लिया हुआ कर्ज़",
        "LOAN_REPAYMENT": "कर्ज़ की किस्त",
        "PERSONAL_TRANSFER": "परिवार या दोस्त",
        "REIMBURSEMENT": "लौटाया गया पैसा",
        "BUSINESS_EXPENSE": "मेरे काम के लिए",
        "HOUSEHOLD_EXPENSE": "घर के लिए",
    },
}
