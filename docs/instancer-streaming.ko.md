# Instancer 배포 ZIP 스트리밍

앱의 파일 저장소 업로드를 받아 instancer까지 전체 파일을 메모리에 적재하지 않도록 한다. multer는 전용 tmp-uploads에 파일을 수신하고 SHA256과 ZIP 해제를 파일 스트림으로 처리한다.

`MAX_DEPLOYMENT_FILE_MB`는 양의 정수 MB이고 기본 500MB다. 기존 `INSTANCER_MAX_UPLOAD_BYTES`가 설정되어 있으면 그 바이트 제한이 우선한다. ZIP 해제의 파일 수·선언 크기·실제 추출량 제한은 별도로 유지한다. 업로드 상한을 올린다고 압축 해제 상한이 자동으로 올라가지는 않는다.

임시 파일은 응답 종료 시 제거하고 남은 파일은 단일 instancer의 시작 시 정리한다. 데이터 디렉터리의 디스크 공간도 함께 준비한다. 이 기능은 DB migration을 추가하지 않는다.

기존 로컬 확인 결과:
- 51MB ZIP을 최종 Node 24 앱에서 실제 로컬 instancer까지 스트리밍 전달
