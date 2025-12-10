// weather.js (frontend direct call - demo)
// 1) data.go.kr에서 발급받은 "Encoding" 키를 넣으세요.
const SERVICE_KEY = "여기에_네_서비스키(Encoding)";

function dfs_xy_conv(code, v1, v2) {
  // LCC DFS 좌표변환 (위경도 <-> 격자)
  // 블로그들에서 широко 쓰는 기상청 공식 변환 로직 기반 형태 :contentReference[oaicite:3]{index=3}
  const RE = 6371.00877; // 지구 반경(km)
  const GRID = 5.0; // 격자 간격(km)
  const SLAT1 = 30.0; // 투영 위도1(degree)
  const SLAT2 = 60.0; // 투영 위도2(degree)
  const OLON = 126.0; // 기준점 경도(degree)
  const OLAT = 38.0; // 기준점 위도(degree)
  const XO = 43; // 기준점 X좌표(GRID)
  const YO = 136; // 기준점 Y좌표(GRID)

  const DEGRAD = Math.PI / 180.0;
  const RADDEG = 180.0 / Math.PI;

  const re = RE / GRID;
  const slat1 = SLAT1 * DEGRAD;
  const slat2 = SLAT2 * DEGRAD;
  const olon = OLON * DEGRAD;
  const olat = OLAT * DEGRAD;

  let sn = Math.tan(Math.PI * 0.25 + slat2 * 0.5) / Math.tan(Math.PI * 0.25 + slat1 * 0.5);
  sn = Math.log(Math.cos(slat1) / Math.cos(slat2)) / Math.log(sn);
  let sf = Math.tan(Math.PI * 0.25 + slat1 * 0.5);
  sf = Math.pow(sf, sn) * Math.cos(slat1) / sn;
  let ro = Math.tan(Math.PI * 0.25 + olat * 0.5);
  ro = re * sf / Math.pow(ro, sn);

  const rs = {};

  if (code === "toXY") {
    const ra = Math.tan(Math.PI * 0.25 + (v1) * DEGRAD * 0.5);
    const raa = re * sf / Math.pow(ra, sn);
    let theta = v2 * DEGRAD - olon;
    if (theta > Math.PI) theta -= 2.0 * Math.PI;
    if (theta < -Math.PI) theta += 2.0 * Math.PI;
    theta *= sn;
    rs.x = Math.floor(raa * Math.sin(theta) + XO + 0.5);
    rs.y = Math.floor(ro - raa * Math.cos(theta) + YO + 0.5);
  } else {
    // toLL 필요하면 확장
    rs.x = v1;
    rs.y = v2;
  }
  return rs;
}

function getBaseDateTime() {
  // base_time은 "정시 단위"를 요구함 :contentReference[oaicite:4]{index=4}
  // 실무적으로는 API가 매시 약 40분 이후에 안정적으로 뜨는 경우가 많아
  // 40분을 빼서 계산하는 우회 로직을 많이 사용함(경험적 팁). :contentReference[oaicite:5]{index=5}
  const now = new Date();
  const safe = new Date(now.getTime() - 40 * 60 * 1000);

  const yyyy = safe.getFullYear();
  const mm = String(safe.getMonth() + 1).padStart(2, "0");
  const dd = String(safe.getDate()).padStart(2, "0");
  const hh = String(safe.getHours()).padStart(2, "0");

  return {
    base_date: `${yyyy}${mm}${dd}`,
    base_time: `${hh}00`,
  };
}

function skyCodeToText(sky) {
  // 초단기실황에서 하늘상태를 쓰고 싶다면 다른 값이 필요할 수 있어
  // 여기서는 간단 placeholder
  if (sky === "1") return "맑음";
  if (sky === "3") return "구름많음";
  if (sky === "4") return "흐림";
  return "--";
}

async function fetchUltraNcst(nx, ny) {
  const { base_date, base_time } = getBaseDateTime();

  const url = new URL("https://apis.data.go.kr/1360000/VilageFcstInfoService_2.0/getUltraSrtNcst");
  url.search = new URLSearchParams({
    serviceKey: SERVICE_KEY,
    pageNo: "1",
    numOfRows: "1000",
    dataType: "JSON",
    base_date,
    base_time,
    nx: String(nx),
    ny: String(ny),
  }).toString();

  const res = await fetch(url);
  if (!res.ok) throw new Error("기상청 API 응답 오류");
  const data = await res.json();

  const items = data?.response?.body?.items?.item ?? [];
  const map = {};
  for (const it of items) {
    map[it.category] = it.obsrValue;
  }

  // 초단기실황 주요 카테고리 예: T1H(기온), REH(습도), WSD(풍속) 등 :contentReference[oaicite:6]{index=6}
  return {
    temp: map.T1H,
    humidity: map.REH,
    wind: map.WSD,
    sky: map.SKY, // 있을 수도/없을 수도
  };
}

function setText(id, text) {
  const el = document.getElementById(id);
  if (el) el.textContent = text;
}

function updateUI({ temp, humidity, wind, sky }, placeText = "") {
  if (temp != null) setText("tempNow", `${temp}°C`);
  if (humidity != null) setText("humidity", `${humidity}%`);
  if (wind != null) setText("windSpeed", `${wind}m/s`);

  // 체감온도는 초단기실황에 직접 값이 없어서 간단 계산은 가능하지만
  // 여기선 안전하게 "표시만" 정도로 처리
  if (temp != null && wind != null) {
    // 아주 거친 체감 계산(선택 사항)
    const t = Number(temp);
    const w = Number(wind);
    if (!Number.isNaN(t) && !Number.isNaN(w)) {
      const feels = Math.round(t - (w * 1)); // 단순화
      setText("feelsLike", `체감온도 ${feels}°C`);
    }
  }

  if (sky != null) setText("skyText", skyCodeToText(String(sky)));
  if (placeText) setText("locationName", placeText);
}

function getCurrentPosition() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) reject(new Error("Geolocation 미지원"));
    navigator.geolocation.getCurrentPosition(
      pos => resolve(pos),
      err => reject(err),
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 600000 }
    );
  });
}

async function initWeather() {
  try {
    const pos = await getCurrentPosition();
    const lat = pos.coords.latitude;
    const lon = pos.coords.longitude;

    const grid = dfs_xy_conv("toXY", lat, lon);

    // 위치 텍스트는 reverse geocoding이 필요하지만,
    // 여기선 간단히 "현재 위치 기반"으로 표기
    setText("locationName", "현재 위치 기준");

    const ncst = await fetchUltraNcst(grid.x, grid.y);
    updateUI(ncst, "현재 위치 기준");
  } catch (e) {
    // 위치 권한 거부 등일 때 기본값(서울시청 근처 예시로 많이 쓰는 값)
    // 서울시청 nx=60, ny=127 예시 :contentReference[oaicite:7]{index=7}
    try {
      const ncst = await fetchUltraNcst(60, 127);
      updateUI(ncst, "서울 기준");
    } catch (e2) {
      setText("locationName", "날씨 정보를 불러오지 못했어요");
      console.error(e2);
    }
  }
}

initWeather();


