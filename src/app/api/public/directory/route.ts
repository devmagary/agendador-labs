import { NextResponse } from "next/server";
import { AdminConfigError } from "@/lib/firebase-admin";
import { getPublicDirectoryData } from "@/lib/sigeduc-firestore-sync";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/public/directory
 *
 * Retorna a lista pública de acessos (nome, login, perfil e status de ativação)
 * para exibição na tela inicial, disparando a sincronização com o SIGEduc caso
 * o cache de 6 horas esteja expirado.
 */
export async function GET() {
  try {
    const data = await getPublicDirectoryData();
    return NextResponse.json(data, {
      status: 200,
      headers: {
        "Cache-Control": "no-store, max-age=0",
      },
    });
  } catch (error) {
    if (error instanceof AdminConfigError) {
      console.error("[public-directory] Firebase Admin não configurado:", error.message);
      return NextResponse.json(
        {
          error: "Lista de acessos indisponível no momento (Firebase Admin não configurado).",
          code: "NOT_CONFIGURED",
        },
        { status: 503 }
      );
    }
    console.error("[public-directory] Erro inesperado:", error);
    return NextResponse.json(
      { error: "Não foi possível carregar a lista de usuários.", code: "INTERNAL" },
      { status: 500 }
    );
  }
}
