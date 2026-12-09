# 센티플랜 배포 가이드 (Supabase + Netlify)

전체 흐름은 이렇습니다.

```
[Supabase] DB·로그인 서버 만들기  →  [GitHub] 코드 올리기  →  [Netlify] 화면 배포  →  [Supabase] 배포 주소 등록
```

필요한 것: 이메일 계정 1개, GitHub 계정, 컴퓨터에 Node.js 22 이상 (https://nodejs.org 에서 LTS 설치).
소요 시간: 처음이면 30~40분.

---

## 1단계. Supabase 프로젝트 만들기 (백엔드·DB·로그인)

1. https://supabase.com 접속 → **Start your project** → GitHub 계정으로 가입
2. **New project** 클릭
   - Name: `sentiplan`
   - Database Password: 강한 비밀번호 생성 후 **따로 메모** (나중에 DB 직접 접속할 때 필요)
   - Region: **Northeast Asia (Seoul)** 선택 (한국 사용자에게 가장 빠름)
   - Plan: Free
3. 1~2분 기다리면 프로젝트가 만들어집니다.

## 2단계. DB 테이블과 보안 규칙 만들기

1. 왼쪽 메뉴 **SQL Editor** → **New query**
2. 이 폴더의 `supabase/schema.sql` 파일 내용을 **전부 복사해서 붙여넣기**
3. 오른쪽 아래 **Run** 클릭 → `Success. No rows returned` 가 나오면 성공
4. 왼쪽 **Table Editor** 에서 `profiles, checkins, tasks, quests, friendships, shared_status, cheers` 7개 테이블이 보이는지 확인

> 이 SQL 은 모든 테이블에 RLS(행 단위 보안)를 켭니다. 그래서 브라우저에 공개되는 키를 써도
> 다른 사람의 일정·체크인은 절대 읽을 수 없고, 친구는 "마음 날씨"와 닉네임만 볼 수 있습니다.
> 여러 번 실행해도 안전합니다.

## 3단계. 로그인(Auth) 설정

1. 왼쪽 **Authentication** → **Sign In / Providers** → **Email** 이 켜져 있는지 확인
2. **Confirm email** (이메일 인증)
   - 켜 둠(기본, 권장): 가입하면 인증 메일이 가고, 링크를 눌러야 로그인됩니다.
   - 테스트 중에만 빠르게 하려면 꺼도 됩니다. (무료 플랜은 기본 메일 발송량이 시간당 몇 통으로 아주 적어서, 베타 테스트 인원이 많으면 끄거나 SMTP 를 연결하세요.)
3. URL 설정은 Netlify 주소가 생긴 뒤 **6단계**에서 합니다.

## 4단계. API 키 복사하기

1. 왼쪽 아래 **Project Settings** (톱니바퀴) → **API Keys** (또는 **Data API**)
2. 두 가지 값을 메모합니다.
   - **Project URL**: `https://abcdxyz.supabase.co` 형태
   - **Publishable key** (`sb_publishable_...` 로 시작) — 예전 프로젝트라면 **anon public** 키. 둘 다 그대로 쓸 수 있습니다.
3. ⚠️ **secret key / service_role key 는 절대 쓰지 마세요.** 이 키는 RLS 를 무시하므로 프론트엔드에 넣으면 모든 데이터가 노출됩니다.

### (선택) 내 컴퓨터에서 먼저 확인
```bash
cd sentiplan
npm install
cp .env.example .env
# .env 를 열어 VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY 에 위 두 값을 넣기
npm run dev
```
브라우저에서 http://localhost:5173 → 회원가입 → 체크인까지 되면 Supabase 연결 성공입니다.

## 5단계. GitHub 에 코드 올리기

1. https://github.com/new 에서 저장소 생성 (이름 `sentiplan`, **Private** 권장)
2. 컴퓨터 터미널에서:
```bash
cd sentiplan
git init
git add .
git commit -m "센티플랜 MVP"
git branch -M main
git remote add origin https://github.com/<내아이디>/sentiplan.git
git push -u origin main
```
> `.env` 는 `.gitignore` 에 들어 있어서 올라가지 않습니다. (정상)
> 터미널이 어렵다면 GitHub Desktop 앱으로 폴더를 끌어다 올려도 됩니다.

## 6단계. Netlify 로 배포하기

1. https://app.netlify.com 접속 → GitHub 계정으로 가입
2. **Add new project** (또는 Add new site) → **Import an existing project** → **GitHub** → `sentiplan` 저장소 선택
3. 빌드 설정은 `netlify.toml` 이 자동으로 채웁니다. 확인만 하세요.
   - Build command: `npm run build`
   - Publish directory: `dist`
4. 같은 화면의 **Environment variables** (또는 배포 후 **Project configuration → Environment variables**) 에 추가:

   | Key | Value |
   |---|---|
   | `VITE_SUPABASE_URL` | 4단계의 Project URL |
   | `VITE_SUPABASE_ANON_KEY` | 4단계의 Publishable(anon) key |

5. **Deploy** 클릭 → 1분 정도 후 `https://랜덤이름.netlify.app` 주소가 생깁니다.
6. 주소 이름 바꾸기: **Project configuration → Change project name** → 예: `sentiplan-inha` → `https://sentiplan-inha.netlify.app`

> ⚠️ 환경변수는 **빌드할 때** 코드에 들어갑니다. 배포 후에 변수를 추가·수정했다면
> **Deploys → Trigger deploy → Clear cache and deploy site** 로 다시 빌드해야 반영됩니다.
> 화면 오른쪽 위에 "데모 모드" 가 보이면 변수가 안 들어간 것입니다.

## 7단계. Supabase 에 배포 주소 등록 (이메일 인증 링크용)

1. Supabase → **Authentication → URL Configuration**
2. **Site URL**: `https://sentiplan-inha.netlify.app` (내 Netlify 주소)
3. **Redirect URLs** 에 추가:
   - `https://sentiplan-inha.netlify.app/**`
   - `http://localhost:5173/**` (로컬 개발용)
4. **Save**

이걸 안 하면 인증 메일 링크가 `localhost` 로 열려서 "사이트에 연결할 수 없음" 이 뜹니다.

## 8단계. 최종 확인 체크리스트

- [ ] Netlify 주소에서 회원가입 → 인증 메일 링크 클릭 → 로그인 성공
- [ ] 아침 체크인 → AP 숫자 표시, Supabase Table Editor 의 `checkins` 에 한 줄 생김
- [ ] 일정 추가·완료 → `tasks` 테이블에 반영, 경험치 토스트 표시
- [ ] 일기 저장 → Supabase 어느 테이블에도 일기 내용이 **없는 것** 확인 (기기에만 저장)
- [ ] 다른 계정(시크릿 창)으로 가입 → 친구 코드로 서로 추가 → 마음 날씨·응원 확인
- [ ] 휴대폰 브라우저로 접속 → 공유 메뉴의 "홈 화면에 추가" 로 앱처럼 사용

이후에는 코드를 고쳐 `git push` 만 하면 Netlify 가 자동으로 다시 배포합니다.

---

## GitHub 없이 빠르게 올리는 방법 (대안)

1. 4단계까지 끝낸 뒤, 컴퓨터에서 `.env` 를 채우고 `npm install && npm run build`
2. https://app.netlify.com/drop 에 생긴 `dist` 폴더를 **끌어다 놓기**
3. 7단계 URL 등록

단, 이 방법은 고칠 때마다 다시 빌드해서 끌어다 놓아야 하고, 새로고침 설정(`netlify.toml`)이 적용되지 않습니다.
이 앱은 주소가 하나(`/`)뿐이라 문제는 없지만, 팀 작업에는 GitHub 방식을 권장합니다.

## 자주 생기는 문제

| 증상 | 원인과 해결 |
|---|---|
| 오른쪽 위에 "데모 모드" 표시 | Netlify 환경변수 이름 오타(`VITE_` 접두어 필수) 또는 추가 후 재배포 안 함 |
| 가입 후 "확인 메일을 보냈어요" 인데 메일이 안 옴 | 스팸함 확인. 무료 기본 메일은 발송 제한이 있음 → 테스트 중엔 Confirm email 끄기 |
| 인증 링크가 localhost 로 열림 | 7단계 Site URL 미설정 |
| `permission denied for table ...` | 2단계 SQL 이 끝까지 실행 안 됨 → 다시 전체 Run |
| `relation "public.profiles" does not exist` | 2단계 SQL 미실행 |
| 친구 코드를 찾을 수 없음 | 코드는 대문자 8자리. 상대가 가입 후 로그인까지 했는지 확인 |
| 가입했는데 "불러오는 중…" 에서 멈춤 | SQL 실행 **전에** 가입한 계정이라 프로필이 없음 → Authentication > Users 에서 그 계정 삭제 후 다시 가입 |

## 비용
- Supabase Free: DB 500MB, 월간 활성 사용자 5만 명까지 (MVP·베타에 충분). 단, 1주일 동안 접속이 없으면 프로젝트가 일시정지되니 대시보드에서 Restore 하면 됩니다.
- Netlify Free: 개인 프로젝트·베타 테스트 규모에 충분.
(요금 정책은 바뀔 수 있으니 각 사이트의 Pricing 페이지에서 최신 내용을 확인하세요.)
