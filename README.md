# AirCast · Ver 0.1.111

개인 맞춤형 야외환경 정보 및 예보 PWA.
- 기본: Open-Meteo 날씨·24시간/7일 예보·CAMS PM 추정·일출/일몰 (비상업용)
- 공공데이터 중계 설정 후: 에어코리아 측정소 실측, 기상청 초단기실황·단기예보·꽃가루 위험지수
- 지역 추가/검색/GPS, 카드 표시 및 순서, 테마, 설정 저장, 오프라인 앱 화면
- 자료가 없는 경우 수치를 만들지 않음. 모델 추정과 관측을 구분.

## GitHub Pages
Settings → Pages → Deploy from a branch → main / (root). 앱: https://csamna.github.io/aircast/

## 공공데이터 중계 서버 (Cloudflare Workers)
1. Cloudflare 계정에서 Worker 생성. 로컬 Wrangler 사용 시 worker 폴더에서 `npx wrangler deploy`.
2. `npx wrangler secret put DATA_GO_KR_KEY`에 공공데이터포털 **일반 인증키(Decoding)** 입력. 브라우저/공개 저장소에는 입력하지 않는다.
3. Worker URL을 AirCast의 설정 → 공공데이터 연동 → 중계 서버 주소에 입력.
4. 지역에 맞는 측정소 이름과 꽃가루 지역코드를 설정. 기본 서울 서대문구는 서대문구 측정소 및 서울 지점코드; GPS/새 위치는 측정소·지역코드를 수동 설정한다.
5. 실제 응답과 발표시각·데이터 품질을 검증한다. 공개 서비스 전 API_LIMIT 바인딩 등 호출 제한, API 요금·쿼터·이용 조건을 확인한다. CORS만으로 인증되지 않은 호출을 막을 수 없다.

Worker는 인증키를 저장하지 않는 정적 웹과 별도로 배포한다. API 키가 등록되기 전에는 실제 관측/꽃가루 호출 검증 불가. 꽃가루 비시즌에는 API 호출하지 않고 비시즌 표시. Open-Meteo는 현재 조건도 관측이 아닌 모델 값이다.

자료 출처: https://www.data.go.kr/data/15073861/openapi.do / https://www.data.go.kr/data/15084084/openapi.do / https://www.data.go.kr/data/15085289/openapi.do / https://open-meteo.com/

## 데이터 출처 선택
현재·시간별 날씨, 미세먼지, 일별 예보의 출처를 설정에서 각각 선택. 공식 우선은 미제공 시 모델로 대체하며, 공식만은 대체하지 않는다. 기상청 일별 예보는 단기예보 기간만 표시한다. 일출·일몰은 Open-Meteo, 꽃가루는 기상청.

기본 Worker 주소: https://aircast-api.csam-na.workers.dev (설정에서 변경 가능). 런타임 Secret으로 DATA_GO_KR_KEY를 등록하세요.

시간별 예보에는 각 시간의 날짜(MM/DD)를 표시하고 날짜가 바뀌는 첫 카드를 강조한다.

JS/CSS 버전별 URL과 실제 실행 코드의 버전 표시를 사용해 배포 중 캐시 불일치를 방지한다.

시간별 예보 카드의 상단 라인과 날짜 표시는 날짜별로 파스텔 하늘색·살구색·분홍색을 순환 사용한다.

## 미세먼지와 종합 예보
- 에어코리아 현재 측정값과 미래 CAMS 모델을 구분한다. Open-Meteo 시간별 5일 예보를 이용해 24시간 및 5일 카드를 표시한다. 일평균/아침 06–11시·점심 12–17시·저녁 18–23시 평균은 해당 구간 전체 샘플이 있을 때 계산한다. 두 오염물질 중 높은 등급을 표시하고 한 자료만 있는 경우 표시한다.
- 국내 4단계 또는 AirCast 자체 8단계(WHO 공식 등급 아님) 선택 가능. 같은 농도라도 등급은 달라질 수 있다. 종합예보는 날씨의 설정된 자료원과 모델 대기질을 시간·날짜로 맞춘다.

승인된 H안 아이콘: icon-v111-192.png / icon-v111-512.png. 실제 알파 투명 라운드 모서리(약 15%), purpose any. 기존 PWA ID, manifest URL 및 시작 배경 유지.
