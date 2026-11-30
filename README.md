# 최종본1 · 현재 작업본

**2026-11-30 반영본:** 사용자 ZIP의 출처·대사·시간 수정과 BGM 6구간, 효과음 8곳을 로컬·배포 기준본에 반영했습니다. 66장면 / 371초. 무음 백업은 `보관/무음버전-20261129-182117.zip`, 출처는 [AUDIO-SOURCES.md](AUDIO-SOURCES.md)입니다.

현재 버전·반영 시각·길이는 [현재본.txt](현재본.txt)에서 확인합니다. 로컬과 게시 사이트의 버전은 현재본 안내를 확인합니다.

- **로컬 실행:** `실행.cmd` → http://127.0.0.1:8765 (고정 주소)
- **배포 사이트:** https://ai-story-team-preview.feyode8.chatgpt.site
- **현재 프로젝트 ZIP:** `exports/최종본1.zip`
- **영상 저장:** 편집기 오른쪽 **03 / 영상 저장** (720p/1080p, 자막·채팅·효과·음악 포함)
- **편집 사용법:** [EDITOR.md](EDITOR.md)

화면에 **공유 기준본과 동일**이면 배포된 기본 내용과 같습니다. **개인 편집**이면 해당 브라우저에서만 바꾼 내용이므로 프로젝트 ZIP으로 저장해 전달해야 공유 기준본에 반영됩니다.

## 파일 위치

- `chapters/`, `json/`: 대사·시간·효과의 원본
- `사진/`: 원본과 수정 이미지 (실제 사용 파일은 챕터에서 참조)
- `project.json`: 챕터 순서·현재 버전
- `editor.json`: 원본에서 생성한 최신 편집 설정
- `releases/최종본1/`: 현재 배포 기준본 보관
- `보관/`: 이전 시험 영상·임시 작업. 현재본에 사용하지 않음

## 동기화와 배포 준비

```powershell
node scripts/sync_edit.mjs "C:/Users/blueb/Downloads/story-project.zip" final1-sync-next
node scripts/check_project.mjs
python scripts/prepare_site.py
```

버전 ID는 영문 소문자·숫자·하이픈으로 지정합니다. 새 ZIP에서 바뀐 부분만 합치며 새 그림과 삽입 장면을 유지합니다. 배포 준비는 로컬 원본과 editor.json·배포 ZIP이 같은지 먼저 검증하고, 이전 배포 출력은 백업한 뒤 새로 만듭니다. 생성된 `.sites/ai-story-team-preview/dist/`를 직접 편집하지 않습니다. 실제 게시는 Sites 배포 도구로 수행합니다.

검증: `node --test player/project.test.mjs player/edit-model.test.mjs scripts/merge-edits.test.mjs`

## 정리된 보관 파일

- `audio/`: 현재 재생에 사용하는 음원
- `data/audio-sources/`: 음원 메타데이터와 라이선스
- `보관/음원원본/`: 편집 전 다운로드 음원과 효과음 묶음
- `보관/반영전-*/`: 최신 ZIP 반영 전 백업
- `.sites/backups/`: 이전 배포 출력과 패키지
