"""Adapt the pinned upstream's legacy test names and copy, in the test image only.

Its production package is kgu_openapi and its current response messages differ
from test_service.py. Keep all status, schema, session and parser assertions;
update only those stale literals. Never rewrite the school API source.
"""

from pathlib import Path

path = Path("/app/tests/test_service.py")
source = path.read_text(encoding="utf-8")
replacements = {
    '"kgu_api.': '"kgu_openapi.',
    '"detail": "학생 인증에 성공했어요"': '"detail": "학생 인증 성공"',
    '"detail": "학번 또는 비밀번호를 잘못 입력했어요"': '"detail": "학번 또는 비밀번호를 잘못 입력했어요."',
    '"detail": "LMS에 문제가 발생해 요청을 처리하지 못했어요"': '"detail": "서버에 문제가 발생해 요청을 처리하지 못했어요."',
    '"detail": "문제가 발생했어요"': '"detail": "알 수 없는 문제가 발생했어요. 관리자에게 문의해 주세요."',
}
for old, new in replacements.items():
    if old not in source:
        raise RuntimeError("Upstream tests changed; review the legacy test adapter.")
    source = source.replace(old, new)
path.write_text(source, encoding="utf-8")
