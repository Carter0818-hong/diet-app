#!/usr/bin/env python3
"""식약처 '전국통합식품영양성분정보' 표준데이터를 공공데이터포털에서 받는다.

- 15100070: 음식 (기본값)
- 15100065: 원재료성식품 (바나나·우유·아몬드 같은 단품)
- 15100066: 가공식품 (그리드 다운로드는 5만 건까지만 받아진다)

https://www.data.go.kr/data/<pk>/standard.do 의 다운로드 버튼이 쓰는 것과 같은
JSON 엔드포인트(/download/columList.json, /download/standard.json)를 호출해
원본 그대로 out_dir/에 저장한다. 받은 파일은 신뢰하지 않는 데이터로 보고,
변환은 build_foods.py가 따로 한다.

사용법: python3 -I tools/fetch_mfds.py <out_dir> [pk]
"""
import json
import sys
import time
import urllib.parse
import urllib.request

BASE = "https://www.data.go.kr"
UA = "Mozilla/5.0 (compatible; diet-app data fetch)"


def get_json(url):
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=120) as r:
        body = r.read()
    return json.loads(body.decode("utf-8"))


def main(out_dir, PK="15100070"):
    import os

    os.makedirs(out_dir, exist_ok=True)
    header = get_json(f"{BASE}/download/columList.json?pk={PK}&ext=JSON")
    with open(os.path.join(out_dir, "header.json"), "w", encoding="utf-8") as f:
        json.dump(header, f, ensure_ascii=False)
    total = int(header["totalCount"])
    table = header["tableVO"]["svcTableNm"]
    cols = header["tableVO"]["colNmList"]
    per = 10000
    pages = (total + per - 1) // per
    print(f"total={total} pages={pages} table={table}")
    for page in range(1, pages + 1):
        params = [("svcTableNm", table), ("totalCount", str(total)), ("perPage", str(per)), ("page", str(page))]
        if isinstance(cols, list):
            params += [("colNmList", c) for c in cols]
        else:
            params.append(("colNmList", str(cols)))
        url = f"{BASE}/download/standard.json?publicDataPk={PK}&" + urllib.parse.urlencode(params)
        rows = get_json(url)
        with open(os.path.join(out_dir, f"page-{page}.json"), "w", encoding="utf-8") as f:
            json.dump(rows, f, ensure_ascii=False)
        print(f"page {page}: {len(rows)} rows")
        time.sleep(1)


if __name__ == "__main__":
    if len(sys.argv) not in (2, 3) or (len(sys.argv) == 3 and sys.argv[2] not in ("15100070", "15100065", "15100066")):
        print(__doc__)
        sys.exit(1)
    main(*sys.argv[1:])
