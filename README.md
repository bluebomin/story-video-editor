# Story Video Editor · 챕터별 영상 편집기

사진과 채팅으로 구성한 이야기를 브라우저에서 재생하고, 자막·장면 시간·배경음악을 편집해 MP4로 내보내는 프로젝트입니다. HTML/CSS/JavaScript와 Python으로 구성하며, 현재 기말 발표용 예제 이미지와 대본을 포함합니다.

## 빠른 시작

Python 3를 설치한 뒤 저장소를 내려받아 프로젝트 폴더에서 실행합니다.

```powershell
git clone https://github.com/bluebomin/story-video-editor.git
cd story-video-editor
python serve.py
```

Windows에서는 `실행.cmd`를 더블클릭해도 됩니다. 미리보기에는 추가 패키지가 필요하지 않습니다. MP4 출력에는 아래 패키지를 설치하세요.

```powershell
python -m pip install -r video-requirements.txt
```

Chrome이나 Edge가 없으면 `python -m playwright install chromium`도 실행하세요. 자세한 편집·영상 출력 방법은 [EDITOR.md](EDITOR.md)에 있습니다.

## 주요 기능

- 챕터별 사진·채팅 재생과 자막·표시 시간 편집
- 썸네일 드래그로 챕터 내 장면 순서 변경
- 페이드·디졸브 전환과 사진 확대·축소 효과
- 음악·효과음 구간과 음량 편집
- 브라우저 자동 저장과 음악 포함 프로젝트 ZIP 공유
- Python과 FFmpeg를 통한 MP4 출력

## 개발 검증

Node.js를 설치한 환경에서 모델 테스트를 실행할 수 있습니다. 브라우저 검증에는 위 Python 패키지와 Chrome/Edge 또는 Playwright Chromium이 필요합니다.

```powershell
node --test player/project.test.mjs player/edit-model.test.mjs
python tests/editor_browser_test.py
```

출력 영상, 브라우저 검증 이미지, 임시 작업 파일은 Git에서 제외합니다.

웹에서 자막·시간·음악 구간을 편집하고 Python으로 MP4를 만들 수 있습니다. 사용법은 [EDITOR.md](EDITOR.md)를 참고하세요. 브라우저 편집은 기본 챕터 JSON을 직접 덮어쓰지 않으며, 음악 포함 ZIP으로 저장·공유합니다.

실행.cmd를 더블클릭하면 브라우저가 열립니다. Python 3 외에 설치할 패키지는 없습니다.

## 작업 구조

- project.json: 전체를 컨트롤하는 설정. chapters 배열의 순서가 재생 순서입니다.
- chapters/01/chapter.json ~ chapters/10/chapter.json: 챕터별 사진·대사·시간.
- player/project.mjs: 전체 설정과 챕터들을 읽어서 재생 목록을 만드는 스크립트.
- player/player.js: 키보드 조작, 자동 재생, 챕터 선택·반복.
- 사진/: 현재 원본 사진. 파일명은 변경하지 않았습니다.
- json/: 기존 채팅 대사. design/의 독립 채팅 화면도 유지합니다.

01은 표지와 학교, 02는 식탁, 03은 첫 진료, 04는 첫 AI 상담, 05는 AI와 학교생활, 06은 재진, 07은 몰입 뒤 빈자리, 08은 회복, 09는 계절과 새 학년, 10은 엔딩입니다.

## 전체 재생 제어

project.json에서 챕터의 enabled를 false로 하면 전체 재생에서 제외됩니다. 배열 순서를 바꾸면 재생 순서도 바뀝니다. playback.chapter는 "all" 또는 "ch04"처럼 지정합니다. playback.loop는 선택 범위 반복, speed는 재생 배속입니다. 자동으로 재생을 시작하지는 않습니다.

브라우저에서도 재생 범위(전체/개별 챕터), 배속, 반복 여부를 바꿀 수 있습니다. 챕터를 선택하면 해당 챕터만 재생하고 끝에서 멈춥니다. 반복을 켜면 해당 범위의 처음으로 돌아갑니다. 브라우저의 변경은 파일에 저장되지 않습니다. 파일을 수정한 뒤 새로고침하세요.

## 사진과 대사 추가

해당 chapter.json의 scenes 배열에 아래처럼 장면을 추가합니다. image는 **그 chapter.json 파일 기준 상대 경로**입니다. 기존 사진은 ../../사진/파일명.png, 챕터 폴더 안에 새로 둔 사진은 images/파일명.png처럼 씁니다. 폴더를 자동 검색하지 않으므로 사진을 넣은 다음 JSON에도 추가하세요.

```json
{
  "id": "dinner-new-shot",
  "title": "저녁 대화",
  "image": "images/새사진.png",
  "steps": [
    "첫 번째 대사",
    {"speaker": "소녀", "text": "두 번째 대사", "duration": 3},
    {"speaker": "엄마", "text": "세 번째 대사", "duration": 4},
    {"text": "", "duration": 2}
  ]
}
```

문자열만 써도 한 단계의 대사로 처리합니다. 같은 사진에서 steps 순서대로 대사가 바뀌고 마지막 단계 다음에 다음 사진으로 넘어갑니다. 빈 문자열은 사진만 보여줍니다. duration은 해당 단계에서 기다리는 초입니다. 장면에 enabled:false를 붙이면 잠시 제외할 수 있습니다.

기본 시간은 project.json의 defaults.duration(현재 5초), 챕터별 기본 시간은 chapter.json의 defaults.duration으로 설정합니다. 개별 단계 duration이 최우선입니다. 사진 크기가 같으므로 자막 위치를 사진마다 다시 설정할 필요가 없습니다. 공통 자막 설정은 project.json의 caption입니다. fontSize는 화면 너비 기준, bottom·width는 백분율입니다.

## 새 챕터 추가

1. chapters/11/chapter.json을 만들고 title, defaults, scenes를 넣습니다.
2. project.json의 chapters 배열에 아래 항목을 원하는 순서에 넣습니다.

```json
{"id":"ch11", "title":"추가 챕터", "file":"chapters/11/chapter.json", "enabled":true}
```

## 조작과 녹화

- Enter / →: 다음 대사·장면, ←: 이전 단계
- Space: 자동 재생·일시정지 (남은 시간 유지)
- R: 현재 장면 처음, F: 전체화면, H: 조작부·커서 숨기기/표시
- 전체 처음부터 버튼: 현재 선택 범위 처음으로 돌아가기

녹화 전 F와 H를 누르고 화면 녹화를 시작한 뒤 Enter 또는 Space로 진행하세요. 배속을 변경하면 현재 단계의 대기 시간을 새 배속으로 다시 셉니다.

채팅 장면은 source로 기존 대사 JSON을 연결하며, 메시지가 하나씩 나타납니다. 장면의 durations 배열로 메시지별 초를 지정하거나 defaults.chatDuration으로 기본 시간을 정합니다. 채팅 source도 챕터 파일 기준 상대 경로입니다.

## 현재 범위

사진 56장면과 채팅 3장면의 기존 순서·내용을 보존했습니다. 사진 연결은 파일명과 스토리보드 기준의 임시 배치입니다. 초반 따돌림 빌드업과 식탁 연결 대사는 추가했으며, 나머지 일반 장면 대사는 비어 있고, 전체 길이는 아직 6분 30초에 맞추지 않았습니다. 앱 삭제·음성·음악은 후속 작업입니다. 현관 공황 구간은 빈 교실에서 고립을 자각하는 장면으로 교체했습니다. 첫 AI 상담은 라벤더 이불 위의 휴대폰 사진에 채팅을 얹습니다. 장면의 screen에 left·top·width·height를 백분율로 지정하면 다른 사진에도 위치를 조절할 수 있습니다. UI 색·질감·서체는 design/chat-ink.css에서 공통 수정합니다. 기울어진 폰의 원근 합성은 아직 하지 않았습니다.

검증: node --test player/project.test.mjs


초반 보강: 챕터 01은 급식실의 선택적 자리 거절과 모둠 참여 거절을 포함해 총 51초입니다. 새 컷 4장은 사진/초반빌드업-20261126/에 저장하며 기존 장면 ID는 유지했습니다.

2026-11-28 피드백: 질문/가방 거절을 분리하고 낯선 친구 컷을 제거했습니다. 요청된 대사와 54·55쪽 순서, 38·58쪽 구도를 반영했습니다. 이전 브라우저 대본은 새 기본값과 비교해 겹치지 않는 개인 편집만 복원하며, 충돌하는 이전 대본은 백업 JSON으로 보존합니다.
