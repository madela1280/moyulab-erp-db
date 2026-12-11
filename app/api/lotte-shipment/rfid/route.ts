// app/api/lotte-shipment/rfid/route.ts
//
// PM84+RF88 전용 중계 앱(별도 안드로이드 앱) 전용 API.
// RF88 상단 트리거로 RFID 태그를 읽으면, "가장 최근에 스캔한 송장"에 기기번호로 등록한다.
// POST { tagId: string }
//
// 인증: 헤더 x-rfid-bridge-key 가 RFID_BRIDGE_API_KEY 환경변수와 일치해야 한다.
// (브라우저 로그인 쿠키가 없는 네이티브 앱 호출이라 별도 API 키 사용 — CLAUDE.md 22장과 같은 패턴)

import { NextRequest, NextResponse } from "next/server";
import { registerRfidTagToLatestScan } from "@/api/lotte-shipment/_lib/lotteShipmentService";

export const dynamic = "force-dynamic";

function isAuthorized(req: NextRequest): boolean {
  const expected = String(process.env.RFID_BRIDGE_API_KEY || "").trim();
  if (!expected) return false; // 키 미설정 시 기본 거부(안전 우선)

  const provided = String(req.headers.get("x-rfid-bridge-key") || "").trim();
  return !!provided && provided === expected;
}

// ✅ 2026-12-11 추가: "태그를 읽어도 기기번호가 안 올라간다"는 증상이 반복 보고되는데, 지금까지는
//    요청이 서버에 도착했는지 자체를 확인할 방법이 없었다(성공/인증실패/매칭실패 전부 로그 없이
//    조용히 끝남). 매 요청마다 시각+결과를 로그로 남겨서, 다음에 또 "안 됨" 상황이 생기면
//    pm2 logs erp로 실제 원인(요청 미도착/인증실패/매칭실패)을 바로 구분할 수 있게 한다.
export async function POST(req: NextRequest) {
  const logPrefix = `[rfid ${new Date().toISOString()}]`;

  if (!isAuthorized(req)) {
    console.log(`${logPrefix} UNAUTHORIZED`);
    return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }

  const body = await req.json().catch(() => null);
  const tagId = body?.tagId;

  if (!tagId || typeof tagId !== "string") {
    console.log(`${logPrefix} INVALID_BODY body=${JSON.stringify(body)}`);
    return NextResponse.json({ error: "INVALID_BODY" }, { status: 400 });
  }

  try {
    const result = await registerRfidTagToLatestScan(tagId, { username: null, name: "RFID 중계 앱" });
    if (!result.ok) {
      console.log(`${logPrefix} tagId=${tagId} FAILED reason=${result.reason}`);
      return NextResponse.json({ ok: false, reason: result.reason }, { status: 404 });
    }
    console.log(`${logPrefix} tagId=${tagId} OK invoiceNo=${result.invoiceNo} sendStatus=${result.sendStatus || ""}`);
    return NextResponse.json({ ok: true, invoiceNo: result.invoiceNo, sendStatus: result.sendStatus });
  } catch (e) {
    console.error(`${logPrefix} tagId=${tagId} ERROR`, e);
    return NextResponse.json({ error: "SERVER" }, { status: 500 });
  }
}
