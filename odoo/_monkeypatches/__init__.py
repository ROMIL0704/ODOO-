# ruff: noqa: F401, PLC0415
# ignore import not at top of the file
import os
import time
from .evented import patch_evented


def set_timezone_utc():
    os.environ['TZ'] = 'UTC'  # Set the timezone
    if hasattr(time, 'tzset'):
        time.tzset()


def patch_all():
    patch_evented()
    set_timezone_utc()

    from .codecs import patch_codecs
    patch_codecs()
    from .email import patch_email
    patch_email()
    from .mimetypes import patch_mimetypes
    patch_mimetypes()
    from .pytz import patch_pytz
    patch_pytz()
    from .literal_eval import patch_literal_eval
    patch_literal_eval()
    from .lxml import patch_lxml
    patch_lxml()
    from .num2words import patch_num2words
    patch_num2words()
    from .stdnum import patch_stdnum
    patch_stdnum()
    from .urllib3 import patch_urllib3
    patch_urllib3()
    from .werkzeug_urls import patch_werkzeug
    patch_werkzeug()
    from .zeep import patch_zeep
    patch_zeep()
<<<<<<< eb61cc708ade20542a95f33c3792c4dc2ed55905
    from .win32 import patch_win32
    patch_win32()
||||||| 224c6e8a30401e16c7b214841c7650504b939c2d
=======
    from .markupsafe import patch_markup
    patch_markup()
>>>>>>> 2bfc01c3b315784dda12d1e9921b1a5a7cc3be84
