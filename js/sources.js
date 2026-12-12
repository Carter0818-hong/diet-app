// 앱이 기대는 자료와, 자료가 아니라 앱이 정한 값을 구분해 적는다.
// 링크는 2026-12-12에 내용을 확인한 것만 넣었다.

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
      '튀김·부침·볶음보다 찜·구이·무침, 채소를 먼저 먹기',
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
      '→ 추천 메뉴는 끼니마다 곡류·단백질 반찬·채소 반찬(또는 한 그릇 음식)이 들어가게 짰다',
    ],
  },
  {
    id: 'ydp-eatout',
    title: '영등포구 보건소 「생활속의 영양 - 외식」',
    url: 'https://www.ydp.go.kr/health/contents.do?key=3634&',
    used: [
      '면류의 기름기 있는 국물은 남기기',
      '당질·기름기가 많은 식사는 피하기, 매일 음식을 바꾸어 주문하기',
      '뷔페는 조금씩이라도 합하면 양이 많음, 술도 열량 계산에 넣기',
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
    used: ['음식 검색, 기록 칼로리, 추천 메뉴 칼로리 (100g·100ml당 값과 식품중량)', '이용허락범위: 제한 없음'],
  },
];

// 자료에서 그대로 가져온 것이 아니라 앱이 정한 값
export const APP_CHOICES = [
  '기초대사량: Mifflin-St Jeor 공식, 활동량 계수 1.2~1.9',
  '감량 폭: 하루 500kcal와 유지 칼로리의 20% 중 작은 쪽 (20%는 앱이 정한 보수적 상한)',
  '하한: 성별 하한(남 1,500 / 여 1,200kcal)과 기초대사량 중 큰 값 (기초대사량 하한은 앱의 보수적 선택)',
  '끼니 배분: 아침 25%, 점심 35%, 저녁 30%, 간식 10%',
  '물 목표: 체중 1kg당 33ml, 100ml 단위, 1.5~3.5L (공식 기준이 아닌 어림값, 직접 바꿀 수 있음)',
  '메뉴 구성과 양(반 공기, 2/3 공기 등), 메뉴별 팁',
  '1kg ≈ 7,700kcal: 흔히 쓰는 근사치 (근거 자료에서 직접 확인하지 못함; 질병관리청·대한비만학회의 "하루 500kcal ≈ 주 0.5kg"과 비슷한 크기). 실제 감량은 사람마다 달라요',
  '목표일 계획: 필요한 적자를 운동(설정한 주 횟수·시간 중 가벼운 조합부터)과 식단으로 나누고, 식단 적자 하루 1,000kcal·감량 속도 주 1kg·성별 하한을 넘지 않음',
  '목표일 계획과 빡세게 모드의 섭취 하한은 성별 하한(남 1,500 / 여 1,200kcal)만 적용 (기초대사량 하한은 목표일이 없을 때의 완만한 계획에만)',
  '운동 적자는 (MET − 1) × 체중 × 시간: 쉴 때의 1 MET는 유지 칼로리에 이미 들어 있어서 뺌 (이중 계산 방지). 활동량은 운동을 뺀 평소 생활로 고름',
  '근력 운동은 한 번에 30분, 운동일 중 1·3번째 날 (주 2회)',
  '빡세게 모드의 단백질 위주 메뉴: 열량의 20% 이상이 단백질인 메뉴 (20%는 앱이 정한 기준, 단백질 g/kg 권장량은 확인하지 못해 쓰지 않음)',
  '양 조절 배수 0.75~2배',
];
