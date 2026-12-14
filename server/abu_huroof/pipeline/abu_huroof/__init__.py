"""أبو الحروف — الكتابة الوحدة للمحرك (التدريب + التوليد). لكل لهجة: قواعد + قاموس + كلمات محمد.

    import abu_huroof as ah
    ah.convert("قلبي بيحبك ثواني", dialect="eg")   ← سطر مكتوب بكتابة المحرك (مشكّل + بلا تشكيل) + تقرير كل كلمة
    ah.apply_fixes(tk, plain, dialect="eg")          ← قواعد اللهجة + كلمات محمد على سطر جاهز (بالتدريب، بعد Gemini)

التفاصيل والقواعد: docs/ABU_HUROOF.md
"""
from .core import convert, apply_fixes, load, norm, strip_marks, nfc  # noqa: F401
