import { NextRequest, NextResponse } from "next/server";
import { getServerBackendUrl } from "@/lib/serverBackendUrl";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const apiBase = getServerBackendUrl(request);
    const companyId = body.company_id || "RESSICHEM";
    const response = await fetch(`${apiBase}/api/hr/auth/signup`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-company-id": companyId },
      body: JSON.stringify({ ...body, company_id: companyId }),
    });
    const data = await response.json().catch(() => ({}));
    return NextResponse.json(data, { status: response.status });
  } catch {
    return NextResponse.json({ success: false, message: "Could not create the HR account" }, { status: 500 });
  }
}
