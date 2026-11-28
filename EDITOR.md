# 웹 영상 편집 · 첫 사용

배포된 사이트와 로컬 실행.cmd에서 같은 편집기를 사용할 수 있습니다.

1. 장면을 선택합니다. 오른쪽에서 화자·자막·표시 시간을 바꾸고 **현재 대사 적용**을 누릅니다. 채팅 장면에서는 메시지 주체와 내용을 편집합니다.
2. 같은 사진에 대사를 더 넣으려면 **뒤에 대사 추가**, 지우려면 **현재 대사 삭제**를 사용합니다.
3. 전체 시간 슬라이더로 원하는 시점으로 이동한 뒤 **음악 파일 추가**를 누릅니다. 여러 음악·효과음을 겹쳐 넣을 수 있습니다.
4. **영상 시작**은 완성 영상에서 음악이 시작할 초입니다. **원본 시작/끝**은 음악 파일에서 사용할 구간입니다. 예를 들어 영상 시작 10, 원본 시작 30, 원본 끝 42라면 원본의 30~42초가 영상의 10~22초에 재생됩니다.
5. **음량**은 0~1입니다. 자동 재생으로 그림·자막·음악을 함께 확인하세요. 시간표 아래 갈색 막대는 음악 배치입니다.
6. **프로젝트 ZIP 저장**으로 편집 설정과 음악 파일을 함께 내려받습니다. 팀원은 같은 사이트의 **프로젝트 불러오기**로 이어서 작업합니다.

사진과 기본 챕터는 사이트에 포함됩니다. ZIP에는 편집 설정과 음악만 담깁니다. 같은 기본 프로젝트를 사용하는 사이트/로컬 폴더에서 불러오세요.

## 저장 범위

- 자막·시간·음악 배치는 localStorage, 실제 음악 파일은 IndexedDB에 자동 저장됩니다. 같은 기기·브라우저·사이트 주소에서 복원됩니다.
- 다른 팀원의 브라우저나 공개 기본 대본에는 자동 반영되지 않습니다. 공동 서버 편집 기능은 없습니다. ZIP으로 변경 내용을 전달하세요.
- 브라우저 데이터 삭제, 시크릿 모드 종료, 저장 공간 제한에 대비해 ZIP을 저장하세요.
- 설정 JSON에는 음악 자체가 없습니다. 음악까지 옮기려면 ZIP을 사용하세요.
- 음악을 추가하면 파일이 개인 브라우저에만 보관됩니다. 사이트 전체에 공개 업로드하지 않습니다.
- 자막을 변경한 뒤에는 **현재 대사 적용**을 눌러야 저장됩니다. 시간은 초 단위이며 배속은 미리보기용입니다. MP4는 지정된 시간을 1배속으로 출력합니다.

## 로컬 MP4 출력

이 컴퓨터에는 필요한 Python 패키지를 설치했습니다. 다른 컴퓨터에서는 프로젝트 폴더에서 **영상편집 설치.cmd**를 한 번 실행하세요. Microsoft Edge 또는 Chrome이 설치돼 있으면 그대로 사용합니다. 둘 다 없는 환경은 python -m playwright install chromium으로 렌더링 브라우저를 설치하세요.

**영상 내보내기.cmd**를 더블클릭하고 다운로드한 프로젝트 ZIP을 고릅니다. 기본 결과는 exports/story.mp4입니다. 같은 경로의 기존 결과는 덮어쓰므로 보관할 영상은 이름을 바꿔 주세요.

터미널에서도 실행할 수 있습니다.

```powershell
python video_export.py "C:/Downloads/story-project.zip" --output exports/final.mp4
python video_export.py "C:/Downloads/story-project.zip" --chapter ch04 --output exports/ch04.mp4
python video_export.py --base --width 1280 --output exports/base.mp4
```

기본은 1920×1080, 30fps, H.264 MP4입니다. 자막과 채팅을 포함해 실제 브라우저 화면을 단계별로 렌더링하고, FFmpeg로 음악을 자르고 배치·믹싱합니다. 녹화 대신 직접 파일을 만들 수 있습니다. 일반 사진의 대사 변경과 채팅 메시지 표시만 렌더링하며, 별도 동영상 소스나 자유로운 모션 편집은 현재 지원하지 않습니다.

JSON만 사용한다면 --audio-dir로 음악 폴더를 지정할 수 있습니다. 가장 간편한 방식은 음악 포함 ZIP입니다. 챕터만 출력할 때도 음악의 전체 영상 기준 시간을 해당 챕터에 맞춰 잘라 넣습니다.

## 코드 구조와 검증

- player/edit-model.mjs: 편집 파일 검증·대사 적용·타임라인 계산
- player/editor.mjs: 자막 폼·음악 클립·브라우저 저장·미리듣기
- player/bundle.mjs: 음악 포함 프로젝트 ZIP 입출력
- video_export.py: 브라우저 프레임 렌더링과 FFmpeg MP4 출력

```powershell
node --test player/project.test.mjs player/edit-model.test.mjs
python tests/editor_browser_test.py
python video_export.py exports/editor-test-project.zip --width 640 --limit-seconds 4 --output exports/smoke-audio.mp4
python tests/check_audio_output.py
```
