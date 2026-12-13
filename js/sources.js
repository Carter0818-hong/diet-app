// 앱이 기대는 자료와, 자료가 아니라 앱이 정한 값을 구분해 적는다.
// 링크는 2026-12-12~13에 내용을 확인한 것만 넣었다.

export const REFERENCES = [
  {
    id: 'kdca-obesity',
    title: '질병관리청 국가건강정보포털 「비만」',
    url: 'https://health.kdca.go.kr/healthinfo/biz/health/gnrlzHealthInfo/gnrlzHealthInfo/gnrlzHealthInfoView.do?cntnts_sn=6694',
    used: [
      '하루 섭취 열량을 500kcal 줄이면 일주일에 약 0.5kg 감량 → 감량 폭 상한 500kcal',
      '6개월 동안 현재 체중의 5~10% 감량 목표',
      '저열량 식사요법은 하루 1,200~1,500kcal, 그보다 극단적인 제한은 영양 불균형 주의',
      '세 끼 규칙적으로, 천천히 먹기, 간식·야식 자제 → 간식은 남는 칼로리가 있을 때만 선택으로',
      '유산소 운동 최소 주 150분 이상·주 3~5일, 근력 운동은 큰 근육 중심으로 주 2~3회',
      '감량한 체중 유지에는 주 약 250~300분의 중등도 신체활동',
    ],
  },
  {
    id: 'ksso-2020',
    title: '대한비만학회, 「2020 Korean Society for the Study of Obesity Guidelines for the Management of Obesity in Korea」, J Obes Metab Syndr 30(2), 2021',
    url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC8277596/',
    used: [
      '하루 500~1,000kcal를 줄이는 저열량식으로 주 0.5~1.0kg 감량이 기대됨 → 감량 속도 상한 주 1.0kg, 식단으로 줄이는 양 상한 하루 1,000kcal',
      '초저열량식은 제한된 경우에만, 의료진 관찰과 함께 → 앱은 성별 하한 아래로 짜지 않음',
      '유산소 운동 주 150분 이상 또는 주 3~5회, 근력 운동은 큰 근육 중심 주 2~4회 → 근력 운동을 주 2회 넣음',
    ],
  },
  {
    id: 'kdca-activity',
    title: '질병관리청 국가건강정보포털 「신체활동! 알려드리겠습니다!」 (보건복지부·한국건강증진개발원 2023 한국인을 위한 신체활동 지침서 인용)',
    url: 'https://health.kdca.go.kr/healthinfo/biz/health/gnrlzHealthInfo/gnrlzHealthInfo/gnrlzHealthInfoView.do?cntnts_sn=6251',
    used: [
      '성인: 중강도 유산소 주 150~300분 또는 고강도 주 75~150분, 근력운동 주 2일 이상(한 세트 8~12회)',
      '근력운동을 한 부위는 하루 이상 쉰 뒤 다시 → 근력 운동일을 띄워서 배치',
      '중강도는 쉴 때보다 3.0~5.9배(MET), 강도는 점진적으로 높이기, 준비·정리 운동과 보호 장비로 부상 예방',
    ],
  },
  {
    id: 'compendium-2024',
    title: '2024 Adult Compendium of Physical Activities (Herrmann 외, Journal of Sport and Health Science, 2024)',
    url: 'https://pacompendium.com/',
    used: [
      '운동별 MET 값: 빠르게 걷기 4.8(17200), 보통 걷기 3.8(17190), 조깅 7.5(12020), 실내 자전거 6.8(01200)·가볍게 5.0(01216), 일립티컬 5.0(02048)',
      '수영 자유형 천천히 5.8(18240), 물속 걷기 4.8(18368), 근력 운동 여러 동작 3.5(02054), 맨몸 근력 3.8(02022), 앉았다 일어서기 2.8(02340), 스트레칭 2.3(02101)',
      '소비 칼로리 추정 = MET × 체중(kg) × 시간(h)',
    ],
  },
  {
    id: 'compendium-paper',
    title: 'PubMed: 2024 Adult Compendium of Physical Activities: A third update of the energy costs of human activities',
    url: 'https://pubmed.ncbi.nlm.nih.gov/38242596/',
    used: ['Compendium 논문 정보'],
  },
  {
    id: 'kdj-2022',
    title: '김미향, 「비만한 당뇨병환자의 체중 조절을 위한 임상영양요법」, 당뇨병 23(3), 2022',
    url: 'https://synapse.koreamed.org/articles/1516079616',
    used: [
      '감량 목표 열량 예: 남자 1,500~1,800kcal, 여자 1,200~1,500kcal → 성별 하한 1,500/1,200kcal',
      '800kcal 이하 초저열량식은 장기 적용 권고되지 않음',
      '(당뇨병 성인 대상 자료이므로 일반 성인에게는 참고용)',
    ],
  },
  {
    id: 'nhis-bicycle',
    title: '국민건강보험공단 건강iN 매거진 (보건복지부·한국영양학회 식품구성자전거, 2015 기준)',
    url: 'https://www.nhis.or.kr/magazin/132/html/c07.html',
    used: [
      '곡류 매일 2~4회, 고기·생선·달걀·콩류 매일 3~4회',
      '채소류 매 끼니 2가지 이상, 과일 매일 1~2개, 우유·유제품 매일 1~2잔',
      '→ 집 점심 조합은 곡류(즉석밥·고구마·샌드위치)·단백질(닭가슴살·두부·달걀)·채소(샐러드·방울토마토)를 하나씩 넣었다',
    ],
  },
  {
    id: 'water-kdri',
    title: '「2020 한국인 수분 섭취기준 설정과 앞으로의 과제」, Journal of Nutrition and Health 55(4), 2022',
    url: 'https://koreascience.kr/article/JAKO202226461026414.page?lang=ko',
    used: [
      '수분 섭취기준은 충분섭취량으로, 음식 수분과 액체 수분을 합한 값',
      '총 수분 기준을 음료 섭취 기준으로 쓰면 안 되고 액체 수분 기준을 따로 봐야 함',
    ],
  },
  {
    id: 'water-news',
    title: '스포츠경향 2024-02-16 「생수, 하루 2ℓ 마셔야 하나? ‘NO’」 (한국영양학회 기준 소개 기사)',
    url: 'https://sports.khan.co.kr/article/202402160107003',
    used: ['25세 남성 예시: 음식으로 약 1,400ml, 물·음료로 약 1,200ml'],
  },
  {
    id: 'mfds-food',
    title: '식품의약품안전처 전국통합식품영양성분정보(음식)표준데이터 (공공데이터포털)',
    url: 'https://www.data.go.kr/data/15100070/standard.do',
    used: ['음식 검색, 기록 칼로리, 찐 고구마 값 (100g·100ml당 값과 식품중량)', '이용허락범위: 제한 없음 (공공데이터포털 파일 상세, 2026-12-12 확인)'],
  },
  {
    id: 'mfds-process',
    title: '식품의약품안전처 전국통합식품영양성분정보(가공식품)표준데이터 (공공데이터포털)',
    url: 'https://www.data.go.kr/data/15100066/standard.do',
    used: [
      '간단식 재료(두유, 요프로 컵 블루베리, 그릭요거트, 훈제 닭가슴살, 훈제란, 하루견과, 단백질바, 즉석밥, 연두부, 샐러드팩, 샌드위치)의 100g·100ml당 값과 식품중량(제품 1개 분량)',
      '재료마다 기준 제품 한 가지를 골라 그 값을 썼어요. 같은 종류라도 제품마다 다르니 포장 표시를 확인하세요',
      '이용허락범위: 제한 없음 (공공데이터포털 파일 상세, 2026-12-13 확인)',
    ],
  },
  {
    id: 'mfds-raw',
    title: '전국통합식품영양성분정보(원재료성식품)표준데이터 (공공데이터포털, 농촌진흥청 국가표준식품성분표)',
    url: 'https://www.data.go.kr/data/15100065/standard.do',
    used: ['우유, 바나나, 사과, 방울토마토의 100g당 값', '이용허락범위: 제한 없음 (공공데이터포털 파일 상세, 2026-12-13 확인)'],
  },
  {
    id: 'katch-mcardle',
    title: 'Katch-McArdle 기초대사량 공식 (McArdle·Katch·Katch, 「Exercise Physiology」 교과서; 계산식 소개: LibreTexts 생리학 실습 4.02)',
    url: 'https://med.libretexts.org/Courses/Irvine_Valley_College/Physiology_Labs_at_Home/04%3A_Metabolism_and_Calorie_Burn/4.02%3A_Part_B._Calculating_RMR_based_off_of_Lean_Body_Mass_(LBM)',
    used: [
      '체지방률을 넣으면 기초대사량 = 370 + 21.6 × 제지방량(kg), 제지방량 = 체중 × (1 − 체지방률)',
      '교과서 원문은 확인하지 못했고, 370이라는 상수의 원 논문도 찾지 못했어요 (Cunningham 1980 논문은 501.6 + 21.6 × 제지방량). 체지방률 측정값(체성분계 등)의 오차가 그대로 반영돼요',
    ],
  },
  {
    id: 'niddk-gallstones',
    title: 'NIDDK(미국 국립당뇨병·소화기·신장질환연구소) 「Dieting & Gallstones」 (2017-11 검토)',
    url: 'https://www.niddk.nih.gov/health-information/digestive-diseases/gallstones/dieting',
    used: [
      '"Losing weight very quickly may raise your chances of forming gallstones" — 아주 빨리 빼면 담석이 생길 가능성이 커질 수 있음 → 목표일 우선 경고',
      '천천히 빼면 담석이 덜 생길 수 있고, 6개월에 시작 체중의 5~10% 감량부터 권장',
    ],
  },
  {
    id: 'vlcd-muscle',
    title: 'Janssen, Van Every, Phillips. 「The impact and utility of very low-calorie diets: the role of exercise and protein in preserving skeletal muscle mass」 Curr Opin Clin Nutr Metab Care, 2023',
    url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC10552824/',
    used: [
      '"The main risk from following a VLCD is the potential loss of muscle mass" — 초저열량식의 주된 위험은 근육 손실',
      '근육을 지키려면 근력 운동을 먼저, 그다음 충분한 단백질(최소 1.2~1.5g/kg/일) → 목표일 우선은 근력 운동을 넣고 단백질 위주 메뉴',
      '초저열량식(VLCD)을 다룬 리뷰라 앱의 섭취 하한(남 1,500/여 1,200kcal)보다 낮은 식단 기준이에요. 참고용으로만 썼어요',
    ],
  },
  {
    id: 'aafp-exercise-stop',
    title: 'American Family Physician 환자용 안내 「What Seniors Should Know About Exercise」 (2017)',
    url: 'https://www.aafp.org/pubs/afp/issues/2017/0401/p425-s1.html',
    used: [
      '바로 운동을 멈추고 의사와 상의할 증상: 가슴 통증이나 압박감·숨쉬기 힘듦, 식은땀, 어지럼·메스꺼움, 심한 관절 통증이나 근육 경련',
      '고령자 대상 안내문이고 모두에게 해당하지 않을 수 있다고 적혀 있어요',
    ],
  },
  {
    id: 'msd-exercise',
    title: 'MSD 매뉴얼 일반인용 「적절한 운동의 선택」 (한국어판)',
    url: 'https://www.msdmanuals.com/ko/home/%EA%B8%B0%EC%B4%88/%EC%9A%B4%EB%8F%99%EA%B3%BC-%EA%B1%B4%EA%B0%95/%EC%A0%81%EC%A0%88%ED%95%9C-%EC%9A%B4%EB%8F%99%EC%9D%98-%EC%84%A0%ED%83%9D',
    used: [
      '걷기는 관절에 비교적 무리가 적고, 자전거·일립티컬은 충격이 적은 운동 → BMI 30 이상이면 달리기 대신 빠르게 걷기로 계획',
      '심장·간·신장 질환이 있거나 항응고제를 먹는 사람은 새 운동을 시작하기 전에 의사와 상담',
    ],
  },
];

// 자료에서 그대로 가져온 것이 아니라 앱이 정한 값
export const APP_CHOICES = [
  '목표일 우선(직접 고를 때만): 주 1kg·식단 하루 1,000kcal 상한을 풀고 섭취 하한만 지킴. 운동은 설정 최대치, 식단 적자는 50kcal씩, 그래도 모자라면 매일 보통 걷기 10분씩(하루 최대 90분). 90분과 50kcal 단위는 앱이 정한 값',
  '목표일 우선 예측: 한 주씩 그 체중으로 기초대사량·유지 칼로리·운동 소비를 다시 계산 (1kg ≈ 7,700kcal 근사)',
  '기초대사량: 체지방률을 넣으면 Katch-McArdle, 아니면 Mifflin-St Jeor 공식. 활동량 계수 1.2~1.9',
  '감량 폭: 하루 500kcal와 유지 칼로리의 20% 중 작은 쪽 (20%는 앱이 정한 보수적 상한)',
  '하한: 성별 하한(남 1,500 / 여 1,200kcal)과 기초대사량 중 큰 값 (기초대사량 하한은 앱의 보수적 선택)',
  '끼니 배분: 평일 아침은 고정 조합(기본 두유 1팩 + 요프로 블루베리 1컵), 주말 아침은 권장의 25% / 평일 점심 500kcal(설정에서 변경), 주말 점심 30% / 저녁은 남은 칼로리의 70%(최대 900kcal) / 간식은 마지막에 남은 칼로리',
  '간단식 조합: 편의점·마트에서 바로 사거나 5분 안에 준비되는 재료만으로 앱이 만든 조합. 국·찌개·조림 같은 조리 음식은 추천에서 뺌(음식 검색·기록에는 있음). 끼니 예산 ±7.5% 안의 조합을 날짜마다 돌려가며 고름',
  '두유의 기준 제품(매일두유 오리지널 190ml)은 앱이 고른 것이라, 마시는 두유와 다르면 포장 표시를 보고 설정에서 고쳐야 함',
  '물 목표: 체중 1kg당 33ml, 100ml 단위, 1.5~3.5L (공식 기준이 아닌 어림값, 직접 바꿀 수 있음)',
  '1kg ≈ 7,700kcal: 흔히 쓰는 근사치 (근거 자료에서 직접 확인하지 못함; 질병관리청·대한비만학회의 "하루 500kcal ≈ 주 0.5kg"과 비슷한 크기). 실제 감량은 사람마다 달라요',
  '목표일 계획: 필요한 적자를 운동(설정한 주 횟수·시간 중 가벼운 조합부터)과 식단으로 나누고, 식단 적자 하루 1,000kcal·감량 속도 주 1kg·성별 하한을 넘지 않음',
  '목표일 계획과 빡세게 모드의 섭취 하한은 성별 하한(남 1,500 / 여 1,200kcal)만 적용 (기초대사량 하한은 목표일이 없을 때의 완만한 계획에만)',
  '운동 적자는 (MET − 1) × 체중 × 시간: 쉴 때의 1 MET는 유지 칼로리에 이미 들어 있어서 뺌 (이중 계산 방지). 활동량은 운동을 뺀 평소 생활로 고름',
  '근력 운동은 한 번에 30분, 운동일 중 1·3번째 날 (주 2회)',
  '빡세게 모드의 단백질 위주 메뉴: 열량의 20% 이상이 단백질인 메뉴 (20%는 앱이 정한 기준, 단백질 g/kg 권장량은 확인하지 못해 쓰지 않음)',
  'BMI 30 이상이면 조깅을 빠르게 걷기로 바꿔 계획 (30은 앱이 정한 기준)',
];
