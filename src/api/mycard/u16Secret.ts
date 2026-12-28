import i18next from "../../infra/i18n.ts";
/**
 * 获取用户的 u16Secret
 *
 * u16Secret 是用于匹配和房间认证的时间轮换密钥
 * 每次使用前都需要重新获取，因为它会按时间轮换
 */

const API_URL = "https://sapi.moecube.com:444/accounts/authUser";

interface U16SecretResponse {
  u16Secret: number;
}

export async function getUserU16Secret(
  token: string,
  signal?: AbortSignal,
): Promise<number> {
  if (!token) {
    throw new Error(i18next.t("Errors:Token"));
  }

  try {
    const response = await fetch(API_URL, {
      signal,
      method: "GET",
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });

    if (!response.ok) {
      throw new Error(i18next.t("Errors:Http", { status: response.status }));
    }

    const data: U16SecretResponse = await response.json();

    if (data.u16Secret === null || data.u16Secret === undefined) {
      throw new Error(i18next.t("Errors:NoSecret"));
    }

    return data.u16Secret;
  } catch (error) {
    if (signal?.aborted) throw error;
    const errorMsg =
      error instanceof Error ? error.message : i18next.t("Match:UnknownError");
    console.error("获取 u16Secret 失败:", errorMsg);
    throw new Error(i18next.t("Errors:Secret", { reason: errorMsg }));
  }
}
