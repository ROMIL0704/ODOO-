# Part of Odoo. See LICENSE file for full copyright and licensing details.
import re

from lxml.etree import LIBXML_VERSION

from odoo.tools import parse_version

if tuple(map(str, LIBXML_VERSION)) >= parse_version("2.14.0"):
    import lxml.html  # noqa: PLC0415
    orig_document_fromstring = lxml.html.document_fromstring
    orig_fromstring = lxml.html.fromstring

    RE_STARTS_WITH_TAG = r'^\s*<[\w!-]+'
    RE_STARTS_WITH_TAG_STR = re.compile(RE_STARTS_WITH_TAG)
    RE_STARTS_WITH_TAG_BYTES = re.compile(RE_STARTS_WITH_TAG.encode('ascii'))

    def _wrap_text_node(html):
        if isinstance(html, bytes):
            if not RE_STARTS_WITH_TAG_BYTES.match(html):
                return b"<p>%s</p>" % html
        else:
            if not RE_STARTS_WITH_TAG_STR.match(html):
                return "<p>%s</p>" % html
        return html

    def document_fromstring(html, parser=None, ensure_head_body=False, **kw):
        return orig_document_fromstring(_wrap_text_node(html), parser=parser, ensure_head_body=ensure_head_body, **kw)

    def fromstring(html, base_url=None, parser=None, **kw):
        return orig_fromstring(_wrap_text_node(html), base_url=base_url, parser=parser, **kw)

    lxml.html.document_fromstring = document_fromstring
    lxml.html.fromstring = fromstring
