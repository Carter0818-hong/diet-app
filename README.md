# diet-app

아이폰 Safari에서 **홈 화면에 추가**해 앱처럼 쓰는 식단 관리 웹앱(PWA)입니다.
빌드 도구·서버·외부 API·API 키 없이 정적 파일만으로 동작하고, 기록은 기기의 localStorage에만 저장됩니다.

| 오늘 (목표일) | 하루 식단 | 내일 준비 | 식단 설정 |
| --- | --- | --- | --- |
| ![](docs/screenshots/09-home-goal.png) | ![](docs/screenshots/06-plan-day.png) | ![](docs/screenshots/19-plan-tomorrow.png) | ![](docs/screenshots/20-meal-prefs.png) |

| 목표·운동·칼로리 상세 | 무리한 목표일 | 목표일 우선 | 내 정보 (체지방률) |
| --- | --- | --- | --- |
| ![](docs/screenshots/10-goal.png) | ![](docs/screenshots/12-goal-unsafe.png) | ![](docs/screenshots/22-goal-priority.png) | ![](docs/screenshots/21-profile-bodyfat.png) |

## 기능

- **내 정보**: 키·몸무게·나이·성별·활동량(운동을 뺀 평소 생활)·체지방률(선택)·목표 체중·감량 목표일·강도(목표일 맞춤 / 빡세게). 앱에서 입력하고, 코드에는 개인정보가 없습니다.
- **기초대사량 공식**: 체지방률을 넣으면 Katch-McArdle(370 + 21.6 × 제지방량), 없으면 Mifflin-St Jeor. 어느 공식을 썼는지 칼로리 상세·설정 복사·알림에 표시하고, 몸무게를 새로 기록하면 같은 체지방률로 다시 계산합니다.
- **BMI 30 이상**: 운동 기본값에서 달리기(조깅)를 빼고 빠르게 걷기 같은 관절 충격이 적은 운동으로 바꾸며, 새 운동 전 건강 확인 안내(MSD 매뉴얼)를 보여 줍니다.
- **목표일 계획**: 목표일에 목표 체중이 되도록 하루 적자를 역산해 식단(권장 섭취)과 운동(주 3~4회 × 60~80분 기본, 바꿀 수 있음)으로 나눕니다. 홈과 목표 탭에 D-day, 현재/목표 체중, 진행률, 계획보다 빠름/느림, 주차별 목표 체중. 몸무게를 기록하면 그 체중과 남은 날로 다시 계산합니다. 안전 범위(주 1kg, 식단 하루 −1,000kcal, 섭취 남 1,500/여 1,200kcal 이상)를 넘어야만 맞출 수 있는 목표일이면 넘지 않고, 경고와 함께 목표일에 가능한 체중과 목표에 닿는 날짜를 보여 줍니다. 목표일 당일·지난 뒤에도 안내합니다.
- **빡세게**: 목표일과 관계없이 안전 범위 안에서 가장 빠른 계획(식단+운동)과 도달 날짜, 단백질 비율이 높은 메뉴 위주 추천.
- **목표일 우선**(직접 고를 때만, 처음 기본값은 목표일 맞춤): 주 1kg·식단 하루 1,000kcal 상한을 풀고 섭취 하한(남 1,500/여 1,200kcal)만 지킵니다. 운동은 설정 최대치(기본 주 4회 × 80분, 근력 + 유산소), 모자라면 매일 보통 걷기를 10분씩 늘립니다(하루 최대 90분). 체중이 줄면 기초대사량·운동 소비도 줄어드는 것을 주마다 반영해 목표일 체중을 계산하고, 못 맞추면 목표일 예상 체중과 도달 날짜를 보여 줍니다. 근육 손실·담석 위험·운동을 멈춰야 할 증상 경고를 화면과 알림에 출처와 함께 보여 줍니다.
- **운동**: 요일·횟수·시간·유산소/근력 종류 선택, 근력 주 2회, 아플 때 쉬운 대안. 소비 칼로리는 MET(2024 Compendium) × 체중 × 시간 추정치. 운동 기록.
- **칼로리 상세**: 하루/최근 7일 기초대사량, 활동대사량, 섭취(권장/실제), 운동 소비(계획/실제), 순 적자, 예상 감량과 계산식. 운동은 (MET − 1)만 적자에 넣어 활동 계수와 이중 계산하지 않습니다.
- **목표일이 없을 때**: 감량 폭은 하루 500kcal와 유지 칼로리의 20% 중 작은 쪽, 하한은 성별 하한과 기초대사량 중 큰 값.
- **음식 기록**: 식약처 음식 영양성분 데이터 1,930개 검색, 0.5/1/1.5/2인분 또는 g(ml)로 양 조절, 탄단지 표시, 목록에 없으면 직접 입력. 남은 칼로리 표시.
- **식단 추천**(AI 없음): 편의점·마트에서 바로 사거나 5분 안에 준비되는 단품(닭가슴살, 훈제란, 그릭요거트, 두부, 고구마, 바나나, 샐러드, 샌드위치, 즉석밥, 견과, 우유·두유 등 28개)의 조합만 추천합니다. 국·찌개·조림 같은 조리 음식은 추천하지 않습니다(음식 검색·기록에는 그대로 있음). 음식마다 양(g·ml·개)과 칼로리를 화면과 텔레그램에 보여 줍니다. 하루·내일 준비(장보기 목록)·일주일, 평일 아침 고정(기본 두유 1팩 + 요프로 블루베리), 평일 점심 목표 칼로리(기본 500kcal), 날짜별로 조합이 돌아감, 먹지 않는 음식 제외, 끼니별·하루 전체 "다른 메뉴/다른 식단"(고른 것은 날짜별로 유지), 내 메뉴 추가, "먹었어요"로 음식별 기록.
- **물**: 하루 목표(기본은 체중 × 33ml 어림값, 직접 바꿀 수 있음)와 마신 양.
- **Claude에게 물어보기**: 질문 + 권장 칼로리·오늘 먹은 음식·추천 식단·제외 음식을 한 글로 만들어 클립보드에 복사(복사될 글을 화면에 그대로 보여 줌, 신원 정보·키·몸무게는 넣지 않음).
- **알림**: 텔레그램 봇(아래 발송기) 기본, 예비로 아이폰 캘린더용 `.ics`(Asia/Seoul, 반복 일정, VALARM, 고정 UID, 달별 점심 12개 일정).
- **백업**: JSON 내보내기·가져오기. **오프라인** 동작과 새 버전 반영(서비스 워커).

기본 시간(앱에서 수정): 기상 07:00, 아침 07:30, 점심 홀수 달 11:30·짝수 달 12:00(달별 수정), 저녁 19:00, 내일 계획 20:00, 취침 24:00.

## 식단 추천 방식

`js/plan.js` 첫머리에 같은 설명이 있습니다. 발송기는 같은 계산을 `worker/src/diet_plan.py`로 합니다.

1. 단품 28개(`tools/simple_foods.src.json`)는 식약처 가공식품·원재료성식품·음식 데이터의 **식품코드**로만 적고 숫자는 적지 않습니다. `tools/build_simple_foods.py`가 원본에서 그 코드의 100g(ml)당 값을 읽어 제품 1개 양(식품중량)이나 정한 g으로 계산해 `data/simple_foods.json`에 출처(제품명·업체·데이터 기준일)와 함께 넣습니다. 코드가 없거나 기준량이 100g/ml가 아니면 실패합니다.
2. `tools/build_menus.py`가 끼니별 틀(`tools/menus.src.json`: 아침, 회사 점심, 집 점심, 저녁, 간식)에서 단품 조합을 만들어 `data/menus.json`에 넣습니다(약 2,000개: 아침 286, 회사 점심 145, 집 점심 779, 저녁 584, 간식 230). 순서는 해시로 섞어 연속한 날에 비슷한 조합이 이어지지 않게 했습니다.
3. 끼니 예산(앱이 정한 값):
   - 아침: 평일은 고정 조합(기본 두유 1팩 + 요프로 블루베리 230kcal, 설정에서 끄거나 바꿈), 주말·쉬는 날은 권장의 25%
   - 점심: 회사 가는 날은 설정의 평일 점심 목표(기본 500kcal, 샐러드나 샌드위치 + 닭가슴살·두유·견과·단백질바), 아니면 권장의 30%
   - 저녁: 남은 칼로리의 70%(최대 900kcal)
   - 간식: 남은 칼로리가 60kcal 이상일 때만 남은 만큼
4. 후보는 예산의 ±7.5% 안의 조합이고, 없으면 가장 가까운 조합입니다. 같은 날은 같은 조합, 날짜가 바뀌면 다음 조합입니다. 연이은 날이 거의 같지 않게, 날짜 번호가 홀수인 날은 앞뒤 날의 추천과 재료가 같거나 하나만 다른 조합을 건너뜁니다(1년치 점심·저녁에서 연이은 날 겹침 0건; 권장이 아주 높아 간식 후보가 하나뿐일 때는 간식이 반복될 수 있음). 같은 날 앞 끼니에 나온 품목(고구마 100g·150g처럼 양만 다른 것도 같은 품목)이 없는 조합을 먼저 고릅니다. 평일 고정 아침의 두유·요프로와 기본 단백질인 닭가슴살은 예외입니다. 권장 1,600~1,910kcal 1년치에서 하루 안에 같은 품목이 두 번 나온 날은 2% 안팎이고, 후보가 적은 1,300kcal(18%)·2,200kcal(49%)에서는 더 많습니다. 단백질 위주(빡세게)면 단백질 열량 20% 이상인 조합만 씁니다.
5. 양 배수는 쓰지 않습니다. 끼니 칼로리는 각 단품의 식약처 값(100g당 값 × 양)의 합입니다.
6. 결과(테스트 `tests/plan.test.js`, `tests/python/test_notify.py`): 권장 1,200~2,200kcal에서는 평일·주말 모두 하루 합계가 권장의 ±10% 안입니다. 평일은 아침 230 + 점심 500 + 저녁 최대 900 + 간식(최대 약 470)이라 **권장이 약 2,300kcal 이상이면 평일 합계가 모자랄 수 있고**, 이때 화면과 알림에 ⚠️ 경고와 함께 점심 목표·메뉴를 바꾸라는 안내가 나옵니다. 가장 큰 한 끼는 저녁 약 900kcal입니다.
7. "다른 메뉴"/"다른 식단"으로 고른 조합은 날짜별로 고정돼 앱과 텔레그램 알림에 똑같이 나옵니다. 한 끼만 바꾸면 나머지 아침·점심·저녁은 그대로 두고(그 메뉴로 고정) 간식만 남은 칼로리에 맞춰 다시 고릅니다.
8. **두유**는 제품을 정하지 않아 식약처 가공식품의 일반 두유 한 제품(190ml 125kcal)을 참고값으로 쓰고 화면에 "포장 표시 확인 필요"를 붙였습니다. 두유와 요프로는 설정 → 식단 설정에서 포장의 kcal·단백질로 고칠 수 있고, 고친 값은 "(직접 입력한 값)"으로 표시됩니다.

## 목표일 계획 계산 방법

`js/goal.js`, `js/exercise.js` 첫머리에 같은 설명이 있고, 발송기는 같은 계산을 `worker/src/goal.py`로 합니다.

1. 유지 칼로리(TDEE) = 기초대사량(체지방률이 있으면 Katch-McArdle, 없으면 Mifflin-St Jeor) × 활동 계수. 활동량은 **운동을 뺀 평소 생활**로 고릅니다.
2. 필요한 하루 적자 = (지금 체중 − 목표 체중) × 7,700kcal ÷ 목표일까지 남은 날. 7,700kcal/kg은 근사치입니다(근거 자료에서 직접 확인하지 못함). 질병관리청·대한비만학회 자료의 "하루 500kcal ≈ 주 0.5kg"과 비슷한 크기입니다.
3. 운동 조합(주 횟수 × 한 번 시간)을 가벼운 것부터 보며, 운동으로 못 채운 만큼 식단에서 뺍니다. 식단 적자는 하루 1,000kcal 이하, 섭취는 성별 하한 이상, 전체 적자는 하루 1,100kcal(주 1kg) 이하입니다(대한비만학회 2020: 하루 500~1,000kcal 줄이면 주 0.5~1.0kg).
4. 운동 소비 = MET × 체중 × 시간(화면 표시). 적자에는 (MET − 1) × 체중 × 시간만 넣습니다. 쉴 때의 1 MET는 유지 칼로리에 이미 들어 있기 때문입니다. 근력 운동은 운동일 1·3번째 날에 30분(주 2회, 질병관리청 신체활동 지침).
5. 어떤 조합으로도 목표일을 맞출 수 없으면 안전 범위 안 최대치로 짜고 "목표일에 약 ○kg, 목표 체중은 ○월 ○일쯤"을 보여 줍니다. 빡세게는 처음부터 이 최대치(주 1kg)를 목표로 합니다.
6. 섭취는 10kcal 단위로 내려 적자가 모자라지 않게 합니다(주 1kg을 넘게 되면 10kcal 올림).

7. 목표일 우선: 운동 최대치로 고정하고 식단 적자를 50kcal씩(섭취 하한까지), 그다음 매일 걷기를 10분씩(최대 90분) 늘리며, 한 주씩 그 주 체중으로 유지 칼로리·운동 소비를 다시 계산한 예측이 목표일에 목표 체중에 닿는 가장 약한 계획을 고릅니다. 50kcal·10분·90분은 앱이 정한 값입니다.

확인: 가상 인물 4명 × 목표일 30~400일 × 주 3회/4회에서, 맞출 수 있는 목표일은 목표일까지 목표 체중에 닿고 안전 범위를 지키는지(`tests/goal.test.js`, `tests/python/test_goal.py`). 오늘·지난 날짜·내일(무리한 목표)·빡세게·몸무게 재기록 경계 테스트, JS/Python 결과 비교 1,617건(`tests/python/test_goal_parity.py`).

## 데이터와 출처

- **음식 칼로리**: [식품의약품안전처 전국통합식품영양성분정보(음식)표준데이터](https://www.data.go.kr/data/15100070/standard.do) — 공공데이터포털 파일 상세에 **이용허락범위: 제한 없음**(2026-12-12 확인). 데이터 기준일 2026-11-25.
  - 원본 19,669행 중 업체(프랜차이즈) 제품 15,404행을 빼고 일반 음식 1,930개(이름별 1개)를 `data/foods.json`(약 160KB)에 넣었습니다. 항목: 음식명, 분류, 단위(g/ml), 100g(ml)당 kcal·단백질·지방·탄수화물, 1인분 중량.
  - **기준량**: 원본 영양성분은 전부 100g 또는 100ml당 값입니다. "1인(회)분량 참고량" 열은 모두 비어 있어 "식품중량"(1회 제공 중량)을 1인분으로 씁니다. 식품중량 단위가 기준량과 다르거나 정확히 100이면 1인분 정보 없음으로 두고 g으로 입력받습니다(1,684개는 1인분 있음).
  - 같은 이름이 여러 출처에 있으면 1인분 중량이 있는 행 → 가정식(분석) → 외식(분석) → 외식(재료량) → 산업체급식 → 중고등급식 → 초등급식 순으로 고릅니다.
- **추천 단품 칼로리**(`data/simple_foods.json`, 모두 공공데이터포털 파일 상세에 **이용허락범위: 제한 없음**, 2026-12-13 확인):
  - [식약처 전국통합식품영양성분정보(가공식품)표준데이터](https://www.data.go.kr/data/15100066/standard.do): 샐러드·샌드위치·닭가슴살·즉석밥·두유·요프로·단백질바·견과 등. 화면 미리보기 다운로드는 5만 행까지라 전체 CSV(약 33만 행)를 받아 식품코드로 찾았습니다.
  - [전국통합식품영양성분정보(원재료성식품)표준데이터](https://www.data.go.kr/data/15100065/standard.do)(농촌진흥청 국가표준식품성분표): 바나나·사과·방울토마토·고구마·두부·우유 등.
  - 요프로 블루베리: 가공식품 데이터 "요프로 컵 블루베리"(풀무원다논) 100g당 70kcal·단백질 9g, 식품중량 150g → 1컵 105kcal·13.5g.
- **기초대사량 공식**: Katch-McArdle은 McArdle·Katch·Katch의 운동생리학 교과서 공식으로 확인했지만(LibreTexts), 370이라는 상수의 원논문은 찾지 못했습니다(Cunningham 1980은 501.6 + 21.6 × 제지방량). 출처 화면에 이 점을 적었습니다.
- **식단·감량·물 근거**: 앱의 설정 → "출처·계산 방법 보기"에 링크와 쓴 내용을 적었습니다(`js/sources.js`).
  - [질병관리청 국가건강정보포털 「비만」](https://health.kdca.go.kr/healthinfo/biz/health/gnrlzHealthInfo/gnrlzHealthInfo/gnrlzHealthInfoView.do?cntnts_sn=6694): 하루 500kcal 줄이면 주 0.5kg, 6개월 5~10% 감량, 저열량식 1,200~1,500kcal, 세 끼 규칙적·간식 야식 자제
  - [김미향, 당뇨병 23(3), 2022](https://synapse.koreamed.org/articles/1516079616): 감량 목표 열량 남 1,500~1,800 / 여 1,200~1,500kcal, 찜·구이·무침, 채소 먼저(당뇨병 성인 대상이라 참고용)
  - [건강iN 매거진 – 식품구성자전거](https://www.nhis.or.kr/magazin/132/html/c07.html): 곡류 2~4회, 고기·생선·달걀·콩류 3~4회, 채소 매 끼니 2가지 이상
  - [MSD 매뉴얼 – 적절한 운동의 선택](https://www.msdmanuals.com/ko/home/%EA%B8%B0%EC%B4%88/%EC%9A%B4%EB%8F%99%EA%B3%BC-%EA%B1%B4%EA%B0%95/%EC%A0%81%EC%A0%88%ED%95%9C-%EC%9A%B4%EB%8F%99%EC%9D%98-%EC%84%A0%ED%83%9D): 걷기는 관절에 비교적 무리가 적고 자전거·일립티컬은 충격이 적음, 심장·간·신장 질환이나 항응고제 복용 중이면 새 운동 전 의사와 상의. BMI 30 기준과 조깅 제외는 앱이 정한 값입니다.
  - 목표일 우선 경고: [NIDDK – Dieting & Gallstones](https://www.niddk.nih.gov/health-information/digestive-diseases/gallstones/dieting)(아주 빨리 빼면 담석 가능성이 커질 수 있음), [Janssen 외, Curr Opin Clin Nutr Metab Care 2023](https://pmc.ncbi.nlm.nih.gov/articles/PMC10552824/)(초저열량식의 주된 위험은 근육 손실, 근력 운동 우선·단백질 1.2~1.5g/kg/일; 앱 하한보다 낮은 식단을 다룬 리뷰라 참고용), [AAFP 환자 안내 2017](https://www.aafp.org/pubs/afp/issues/2017/0401/p425-s1.html)(가슴 통증·숨쉬기 힘듦·식은땀·어지럼·메스꺼움·심한 관절 통증이면 바로 멈춤; 고령자 대상 안내)
  - [2020 한국인 수분 섭취기준 논문](https://koreascience.kr/article/JAKO202226461026414.page?lang=ko), [스포츠경향 2024-02-16 기사](https://sports.khan.co.kr/article/202402160107003): 충분섭취량은 음식+액체 수분, 25세 남성 예 액체 약 1,200ml
  - **자료가 아니라 앱이 정한 값**: 감량 폭 20% 상한, 기초대사량 하한, 끼니 예산(평일 점심 500kcal, 주말 아침 25%·점심 30%, 저녁 70%·최대 900kcal), 평일 아침 고정 조합, 단품 목록과 양, BMI 30 저충격 기준, 물 목표 체중×33ml. 성별·연령별 수분 충분섭취량 표 원문은 확인하지 못해 물 목표에 쓰지 않았습니다.

### 음식 데이터 갱신

```sh
python3 -I tools/fetch_mfds.py /tmp/mfds-raw   # 공공데이터포털에서 원본 JSON 받기 (저장소 밖 폴더)
python3 -I tools/build_foods.py /tmp/mfds-raw data/foods.json   # 검증·축소 변환
python3 -I tools/fetch_mfds.py /tmp/mfds-raw65 15100065   # 원재료성식품 원본
# 가공식품 전체 CSV(약 137MB)는 공공데이터포털 15100066 상세의 파일 내려받기로 /tmp/process.csv 에 저장
python3 -I tools/build_simple_foods.py /tmp/mfds-raw65 /tmp/process.csv   # 추천 단품 → data/simple_foods.json (코드가 없으면 실패)
python3 -I tools/build_menus.py                 # 단품 조합 → data/menus.json, worker/src/menus_data.py
npm test
```

받은 원본은 신뢰하지 않는 데이터로 보고, 변환 스크립트가 숫자 범위·기준량·이름 글자를 검사합니다. 갱신한 뒤에는 `js/version.js`와 `sw.js`의 버전을 함께 올리세요.

## 로컬에서 열기

```sh
cd diet-app
python3 -m http.server 8080      # 또는 npm run serve
# 브라우저에서 http://localhost:8080/
```

`file://`로 직접 열면 데이터 불러오기·서비스 워커가 동작하지 않으니 꼭 로컬 서버로 여세요.
같은 Wi-Fi의 아이폰에서 `http://<맥 IP>:8080/`으로 화면은 볼 수 있지만, 서비스 워커(오프라인)는 HTTPS 또는 localhost에서만 켜집니다. 홈 화면 앱으로 제대로 쓰려면 GitHub Pages 같은 HTTPS에 올려야 합니다(아직 올리지 않았습니다).

## 테스트

```sh
npm test        # 앱(JS): 계산, .ics, 식단, 데이터, 저장/백업, 질문 글, PWA 파일
npm run test:py # Python: 텔레그램 발송기(시각·메시지), 데이터 변환 도구, 앱과 발송기 식단 비교(node 필요)
```

### 브라우저 확인 (아이폰 폭)

`tests/e2e/`의 스크립트로 390×844 모바일 화면에서 실제로 눌러 보며 확인했습니다. 하위 경로 동작을 보려고 `/diet-app/` 아래에 띄웁니다.

```sh
mkdir -p /tmp/site && rsync -a --exclude .git ./ /tmp/site/diet-app/
(cd /tmp/site && python3 -m http.server 8766) &
# 별도 폴더에서: npm i playwright-core  (Google Chrome 필요)
node tests/e2e/e2e.mjs /tmp/shots
node tests/e2e/update.mjs /tmp/site /tmp/shots
```

스크린샷: `docs/screenshots/`.

## 배포할 때 (새 버전 반영)

`js/version.js`의 `APP_VERSION`과 `sw.js`의 `VERSION`을 같은 새 값으로 바꿔 올립니다(테스트가 둘이 같은지 확인). 앱을 열면 새 버전을 받아 "새 버전이 있어요" 배너를 띄우고, 다음에 앱을 새로 열 때는 자동으로 적용됩니다. 모든 경로가 상대 경로라 GitHub Pages 하위 경로(`https://<id>.github.io/<저장소>/`)에서도 동작합니다.

## 텔레그램 알림 (worker/, Python)

Cloudflare **Python Workers**의 Cron Trigger(`scheduled` 핸들러)로 도는 작은 발송기입니다(`worker/src/entry.py`). 식단 로직은 앱의 `js/plan.js`를 Python으로 옮긴 `worker/src/diet_plan.py`이고, 메뉴 데이터는 `tools/build_menus.py`가 `data/menus.json`과 같은 JSON을 담아 만드는 Python 모듈 `worker/src/menus_data.py`입니다(Python Workers 번들에서는 `.json` 파일을 경로로 읽을 수 없어 모듈로 묶음). 같은 날짜·설정이면 앱과 같은 식단이 나오는지 `tests/python/test_parity.py`가 JS 결과와 비교합니다.

- 보내는 것(서울 시각):
  - 기상 시각(기본 07:00): 오늘 식단(끼니별 음식 하나하나의 양·kcal), 물 목표, D-day·이번 주 목표 체중, 권장 섭취·**계획 섭취**(추천 식단 합계)·기초대사량(공식)·유지 칼로리·운동 소비·예상 순 적자, 오늘 운동(항목별·합계 예상 소비)
  - 달별 점심 시각(홀수 달 11:30, 짝수 달 12:00, 앱에서 바꾼 값): 점심 음식별 양·kcal
  - 19:00: 오늘 저녁 음식별 양·kcal만
  - **20:00(설정에서 바꿈): 내일 계획** — 끼니별 음식·양·kcal, 권장 vs 계획 합계, 기초대사량·유지 칼로리, 내일 운동(종류·시간, 항목별·합계 소비) 또는 쉬는 날, 예상 순 적자, 🛒 준비할 것. 예전 CONFIG에 이 시각이 없으면 20:00에 보냅니다.
  - 24:00 취침, 물 알림 시각마다 물
- 발송기는 실제로 먹은 양을 모르므로 섭취는 모두 "계획"(추천 식단 합계)으로 적습니다. 실제 섭취는 앱에서만 봅니다. 예전 CONFIG에 기초대사량·유지 칼로리 값이 없고 목표 계획도 없으면 그 줄은 빼고 보냅니다.
- Cron은 `*/5 * * * *` **1개**만 씁니다. Cloudflare 공식 [Limits 문서](https://developers.cloudflare.com/workers/platform/limits/)에 무료 플랜은 계정당 Cron Trigger 5개, cron 실행당 CPU 10ms, 하루 요청 100,000건입니다. 5분마다 깨어나 서울 시각으로 보낼 알림을 고르므로(하루 288회), 시간을 5분 단위가 아니게 정하면 다음 5분에 나갑니다. Cron은 UTC로 돌고, cron 설정 변경은 반영까지 최대 15분 걸릴 수 있습니다.
- 개인 값은 저장소에 넣지 않고 Workers secret으로만 받습니다: `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `CONFIG`(앱에서 복사한 JSON: 권장 칼로리, 물 목표, 시간, 제외 음식, 내 메뉴, 고정한 메뉴, 목표 계획 입력 `goal`(성별·나이·키·활동량·체지방률·최근 몸무게·목표 체중·목표일·강도·운동 설정), `bmr`·`bmrFormula`·`tdee`, 식단 설정 `mealPrefs`(평일 점심 목표·평일 아침·두유/요프로 값), 내일 계획 시각 `schedule.plan`).
- 발송기는 `goal`로 날마다 앱과 같은 계산을 해서 D-day와 그날 권장 섭취·운동을 보냅니다. 몸무게는 복사한 때의 값이므로, **몸무게를 기록하면 설정을 다시 복사해 `CONFIG`를 갱신**해야 앱과 같은 숫자가 나옵니다.

### Python Workers 제약 (공식 문서 기준, 2026-12-12 확인)

- [Python Workers 문서](https://developers.cloudflare.com/workers/languages/python/): `wrangler.toml`에 `compatibility_flags = ["python_workers"]`가 필요합니다. Pyodide(WebAssembly 위의 CPython)로 돌고, 배포할 때 메모리 스냅샷을 만듭니다. 일부 표준 라이브러리 모듈은 없고, threading·multiprocessing은 쓸 수 없습니다. 이 발송기는 표준 라이브러리(json, datetime, pathlib)와 `workers` 모듈만 씁니다.
- 로컬 도구: [uv](https://docs.astral.sh/uv/)와 Node.js가 필요하고, `pywrangler`(`workers-py` 패키지)로 dev·deploy합니다. `worker/pyproject.toml`의 dev 의존성에 들어 있습니다.
- 확인한 문서 페이지에는 "beta" 표기가 없었지만, Python Workers는 JS보다 늦게 나온 기능이라 문서·도구가 자주 바뀝니다. 배포 전에 위 문서를 다시 확인하세요.
- 로컬 런타임 확인(2026-12-12, uv 0.13.15, workers-py 1.17.10, wrangler 4.173.1, Pyodide Python 3.14): `uv run pywrangler dev --test-scheduled`에서 `DRY_RUN=1`과 샘플 CONFIG(`docs/telegram-config-sample.json`, 여러 줄 그대로)로 scheduled를 불러 07:00 아침, 1월 11:30·2월 12:00 점심, 19:00 저녁, 24:00(다음 날 00:00, 전날 날짜로) 취침, 물 알림이 각각 메시지 1개를 만들고, 1월 12:00·2월 11:30·13:05·06:55처럼 예정 없는 시각은 0개인 것을 확인했습니다. 목표일을 넣은 CONFIG에서는 D-day 줄도 나왔습니다. 2026-12-13에는 간단식 조합으로 바꾼 뒤 앱에서 복사한 CONFIG(가상 인물)로 07:00·12:00 점심·19:00 저녁·20:00 내일 계획(12/31 20:00 → 1/1 계획 포함)이 음식별 양·kcal과 함께 나오고, `schedule.plan`·`bmr`·`tdee`·`mealPrefs`가 없는 예전 CONFIG도 20:00에 내일 계획을 보내며 기초대사량·유지 칼로리 줄은 빠지는 것을 확인했습니다.
- 런타임 연결부에서 확인한 것: `controller.scheduledTime`은 밀리초 숫자로 들어옵니다. **secret·변수는 `self.env`로 들어오고 `scheduled`의 `env` 인자는 `None`**이어서 `self.env`를 쓰도록 고쳤습니다. 번들의 `.json` 파일은 `/session/metadata/`에서 읽을 수 없어(`FileNotFoundError`) 메뉴를 Python 모듈로 바꿨습니다. `DRY_RUN=1`이면 토큰이 있어도 보내지 않습니다.
- 확인하지 않은 것: 실제 텔레그램 전송(`fetch` 호출)과 배포 환경의 cron 동작, 로그인·secret 등록(로그인·배포·발송을 하지 않았음).

### 설정 순서

1. **봇 만들기**: 텔레그램에서 `@BotFather`에게 `/newbot` → 이름과 아이디(끝이 `bot`)를 정하면 봇 토큰(`123456:ABC...` 형태)을 줍니다. 토큰은 비밀번호처럼 다루세요.
2. **chat ID 확인**: 만든 봇과 대화를 열어 아무 메시지나 보냅니다. 브라우저에서 `https://api.telegram.org/bot<토큰>/getUpdates`를 열면 `"chat":{"id":123456789,...}`가 보입니다. 이 숫자가 chat ID입니다.
3. **앱 설정 복사**: 앱 → 설정 → 알림 → "텔레그램 발송기용 설정 복사". 내 정보·시간·제외 음식을 바꾸거나 "다른 식단"을 고르면 다시 복사해 4번의 `CONFIG`만 다시 넣으면 됩니다(고정한 메뉴는 앞으로 14일 치가 들어갑니다).
4. **도구 설치와 secret 등록** (uv, Node.js 필요):
   ```sh
   cd worker
   uv sync                                          # pywrangler 등 dev 도구 설치
   uv run pywrangler --version                      # wrangler를 미리 받아 둠 (처음 한 번)
   uv run pywrangler login                          # 브라우저에서 Cloudflare 계정 로그인(무료 계정 가능)
   uv run pywrangler secret put TELEGRAM_BOT_TOKEN  # 1번 토큰 붙여 넣기 (화면에 안 보임)
   uv run pywrangler secret put TELEGRAM_CHAT_ID    # 2번 숫자
   pbpaste | python3 -m json.tool > /dev/null && echo "JSON OK"   # 3번에서 복사한 내용이 올바른 JSON인지 확인
   pbpaste | uv run pywrangler secret put CONFIG    # 클립보드의 JSON을 그대로 등록
   ```
   - `CONFIG`는 여러 줄 JSON입니다. 대화형 입력(`secret put CONFIG`만 치고 붙여 넣기)은 줄바꿈에서 입력이 끝나 첫 줄만 들어갈 수 있으니, 위처럼 **`pbpaste |`로 넘기세요**. 이때 wrangler는 표준 입력 전체를 값으로 쓰고 끝의 공백·줄바꿈만 잘라냅니다(wrangler 4.173 소스 `readFromStdin`·`trimTrailingWhitespace` 확인). `pywrangler`는 표준 입력을 그대로 `npx wrangler`에 넘깁니다.
   - 워커가 아직 없으면 wrangler가 새로 만들지 묻는데, `pbpaste |`처럼 입력이 파이프이면 묻지 않고 "예"로 진행해 워커를 만듭니다. 먼저 6번 배포를 해 두어도 됩니다(토큰이 없으면 보내지 않고 로그만 남김).
5. **보내기 전에 로컬 확인(선택)**: `worker/.dev.vars`(`.gitignore`에 있음)를 만들고 아래처럼 실제 워커 런타임에서 돌려 봅니다. `DRY_RUN=1`이면 토큰이 있어도 보내지 않고 보낼 메시지를 로그로 남깁니다.
   ```sh
   cd worker
   { echo "DRY_RUN=1"; printf "CONFIG='%s'\n" "$(pbpaste)"; } > .dev.vars   # 여러 줄 JSON은 작은따옴표로 감쌈
   uv run pywrangler dev --test-scheduled --port 8788
   # 다른 터미널: time은 밀리초(UTC). 예) 2027-01-05 07:00 서울 = 1799100000000
   curl "http://127.0.0.1:8788/cdn-cgi/local/scheduled?cron=*/5+*+*+*+*&time=1799100000000"
   ```
   로그에 `[dry-run] scheduledTime=... 알림 N개`와 메시지가 나옵니다. 확인이 끝나면 `.dev.vars`를 지우세요. `.dev.vars`를 바꾸면 dev를 다시 시작해야 반영됩니다.
6. **배포**: `uv run pywrangler deploy`. 그다음 5분 단위 알림부터 옵니다. 로그는 `uv run pywrangler tail`.

멈추려면 Cloudflare 대시보드에서 워커를 지우거나 `wrangler.toml`의 `crons = []`로 다시 배포합니다.

### 자동 동기화 (선택)

설정이 바뀔 때마다 `CONFIG`를 다시 복사하지 않아도 되게, 앱이 발송기의 `POST /sync`로 설정과 오늘 기록한 섭취 kcal·물을 보내고 발송기는 Cloudflare KV에 저장합니다. cron은 KV를 먼저 읽고, 없거나 깨졌으면 `CONFIG` secret을 씁니다.

- **KV 무료 한도**(공식 문서 [Limits](https://developers.cloudflare.com/kv/platform/limits/)·[Pricing](https://developers.cloudflare.com/kv/platform/pricing/), 2026-12-13 확인): 키 읽기 하루 100,000, 키 쓰기 하루 1,000, 같은 키 쓰기 1초에 1번, 저장 1GB, 매일 00:00 UTC에 초기화. cron(5분)이 하루 288번 읽고, 앱은 바뀐 뒤 4초 모아서 한 번 보냅니다(실패하면 5초·30초·2분 뒤 다시).
- **보안**:
  - `SYNC_TOKEN` secret(32자 이상)과 `Authorization: Bearer` 토큰을 상수 시간 비교(`hmac.compare_digest`)
  - CORS는 `https://carter0818-hong.github.io`만 허용하고, 다른 Origin이 붙은 요청은 403
  - 본문은 64KB까지, `parse_config`로 검사
  - 저장한 값을 돌려주는 GET은 없음(405)
  - 오류 응답은 `unauthorized`·`bad request` 같은 짧은 말뿐이고, 로그에는 방법과 상태 코드만 남기며 토큰·본문은 남기지 않음
- **앱**: 설정 → 자동 동기화에 **연결 코드**(`https://<발송기 주소>/sync#<SYNC_TOKEN>`)를 한 번 붙여 넣습니다.
  - 설정·몸무게·목표·고른 메뉴·음식/물 기록이 바뀔 때와 앱을 열 때 보냅니다.
  - 마지막 동기화 시각과 오류를 보여 주고, 연결 끊기가 있습니다.
  - 연결 코드는 앱 상태와 다른 저장 키에 둬서 **백업 파일에 들어가지 않고**, 저장소에도 넣지 않습니다.
- **알림의 "기록한 섭취"**: 동기화된 그날 값이 있을 때만 19:00 저녁(지금까지), 20:00 내일 계획, 24:00 취침 알림에 `📝 앱에 기록한 섭취 …kcal · 물 …ml (마지막 동기화 기준)`을 붙입니다. 값이 없으면 지금처럼 "계획"만 씁니다.

설정 순서(사용자가 직접 실행. 이 저장소 작업에서는 실행하지 않았습니다):

```sh
cd worker
uv run pywrangler kv namespace create SYNC_KV          # 나온 id를 wrangler.toml의 [[kv_namespaces]] 주석을 풀고 넣기
openssl rand -base64 36 | tr '+/' '-_' | tr -d '=\n' | pbcopy   # 48자 토큰을 클립보드로
pbpaste | uv run pywrangler secret put SYNC_TOKEN
uv run pywrangler deploy
# 앱 → 설정 → 자동 동기화에 붙여 넣기:  https://<발송기 이름>.<계정>.workers.dev/sync#<클립보드의 토큰>
```

로컬 런타임 확인(2026-12-13, `pywrangler dev`, 임시 KV 바인딩·임시 토큰, 확인 뒤 지움):
- 토큰 없음·틀림 401, 다른 Origin 403, preflight 허용 204/거절 403, GET 405, 70KB 본문 413, 깨진 JSON 400, 정상 200
- 다음 cron이 `설정=kv`로 KV 값을 읽고 저녁 알림에 기록한 섭취 줄을 붙임
- 로그에 토큰 0번
- 브라우저(localhost 출처)에서는 CORS로 막혀 앱에 오류가 표시되는 것까지 봤습니다. GitHub Pages 출처에서 실제로 보내는 것은 배포 뒤 확인이 필요합니다.

### 예비 수단: 캘린더(.ics)

앱 설정의 "예비 수단: 아이폰 캘린더(.ics)로 받기"에서 아침·점심(달별 12개 반복 일정)·저녁·물·잘 준비 알림을 `.ics`로 만듭니다. UID가 고정돼 다시 가져와도 대부분 기존 일정이 갱신되지만, iOS 버전에 따라 중복될 수 있습니다.

## 파일 구조

```
index.html, styles.css, manifest.webmanifest, sw.js, icons/
js/        app.js(화면) calc.js(칼로리·물) goal.js(목표일 계획) exercise.js(운동·MET) plan.js(식단) menu-data.js(단품 조합 펼치기) sync.js(자동 동기화) ics.js(캘린더) nutrition.js(음식 계산·검색)
           schedule.js date.js store.js(저장·백업) ask.js(질문 글) telegram-config.js sources.js meals.js version.js
data/      foods.json(식약처 음식) simple_foods.json(추천 단품, 식약처 가공식품·원재료성) menus.json(단품 조합)
tools/     fetch_mfds.py build_foods.py simple_foods.src.json build_simple_foods.py menus.src.json build_menus.py (Python)
worker/    wrangler.toml pyproject.toml src/entry.py src/notify.py src/diet_plan.py src/menus.py src/goal.py src/sync.py src/menus_data.py (텔레그램 발송기, Python)
tests/     node 테스트(앱), python/(발송기·도구·식단 비교), e2e/(브라우저 확인 스크립트)
docs/      screenshots/, ask-sample.txt, telegram-config-sample.json (테스트용 가상 값)
```

이 앱은 의료 조언을 대신하지 않습니다. 질환이 있거나 임신·수유 중이면 전문가와 상의하세요.
