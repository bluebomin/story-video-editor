# 최종본1 · 현재 작업본

현재 버전·반영 시각·길이는 [현재본.txt](현재본.txt)에서 확인합니다. 로컬과 배포 사이트는 같은 공유 기준본을 사용합니다.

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
