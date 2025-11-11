import { useState, useEffect } from "react";
import pkceChallenge from "pkce-challenge";

// Auth0 설정 객체 타입 정의
interface AuthConfig {
  domain: string;
  clientId: string;
  scope: string;
}

// Auth0 토큰 응답 타입 정의
interface TokenResponse {
  access_token?: string;
  id_token?: string;
  error?: string;
  error_description?: string;
}

const AUTH_CONFIG: AuthConfig = {
  domain: "arin-pang-dev.us.auth0.com",
  clientId: "GxCBPlmQnxccDN2HVNmKZIfCIBQmcb5w",
  scope: "openid profile email offline_access read:mcp-data",
};

export function useAuth() {
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [idToken, setIdToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  useEffect(() => {
    // 1. [기존 로직] 컴포넌트 마운트 시 스토리지에서 토큰을 한 번 읽어옵니다.
    chrome.storage.local.get(["accessToken", "idToken"], (result) => {
      console.log('restored token', result);
      if (result.accessToken && result.idToken) {
        setAccessToken(result.accessToken as string);
        setIdToken(result.idToken as string);
      }
      setIsLoading(false);
    });

    // 2. [✅ 핵심 추가] 스토리지 변경 감지 리스너 정의
    const storageListener = (
      changes: { [key: string]: chrome.storage.StorageChange },
      areaName: string
    ) => {
      // 'local' 스토리지에서 변경이 감지되면
      if (areaName === 'local') {
        
        // accessToken이 변경되었는지 확인
        if (changes.accessToken) {
          // 변경된 값이 있으면(로그인) 그 값을,
          // 없으면(로그아웃) null을 React 상태에 반영합니다.
          console.log('Access token changed, updating state:', changes.accessToken.newValue);
          setAccessToken(changes.accessToken.newValue || null);
        }

        // idToken이 변경되었는지 확인
        if (changes.idToken) {
          console.log('ID token changed, updating state:', changes.idToken.newValue);
          setIdToken(changes.idToken.newValue || null);
        }
      }
    };

    // 3. [✅ 핵심 추가] 리스너를 등록합니다.
    chrome.storage.onChanged.addListener(storageListener);

    // 4. [✅ 핵심 추가] 컴포넌트가 언마운트될 때 리스너를 제거합니다. (메모리 누수 방지)
    return () => {
      chrome.storage.onChanged.removeListener(storageListener);
    };

  }, []); // 의존성 배열은 비워두는 것이 맞습니다.

  const exchangeCodeForToken = async (
    code: string,
    verifier: string
  ): Promise<void> => {
    const tokenUrl = `https://${AUTH_CONFIG.domain}/oauth/token`;
    const params = new URLSearchParams();
    params.append("grant_type", "authorization_code");
    params.append("client_id", AUTH_CONFIG.clientId);
    params.append("code", code);
    params.append("redirect_uri", chrome.identity.getRedirectURL());
    params.append("code_verifier", verifier);
    params.append("prompt", "select_account");

    try {
      const response = await fetch(tokenUrl, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: params,
      });

      const tokenData: TokenResponse = await response.json();

      if (tokenData.access_token && tokenData.id_token) {
        chrome.storage.local.set({ accessToken: tokenData.access_token });
        chrome.storage.local.set({ idToken: tokenData.id_token });
      } else {
        throw new Error(
          tokenData.error_description || "토큰 교환에 실패했습니다."
        );
      }
    } catch (error) {
      console.error("토큰 교환 중 에러 발생:", error);
    }
  };

  const login = async (): Promise<void> => {
    const { code_verifier, code_challenge } = await pkceChallenge();
    const authUrl = new URL(`https://${AUTH_CONFIG.domain}/authorize`);

    authUrl.searchParams.append("client_id", AUTH_CONFIG.clientId);
    authUrl.searchParams.append(
      "redirect_uri",
      chrome.identity.getRedirectURL()
    );
    authUrl.searchParams.append("response_type", "code");
    authUrl.searchParams.append("scope", AUTH_CONFIG.scope);
    authUrl.searchParams.append("code_challenge", code_challenge);
    authUrl.searchParams.append("code_challenge_method", "S256");

    chrome.identity.launchWebAuthFlow(
      { url: authUrl.href, interactive: true },
      (redirectUrl?: string) => {
        if (chrome.runtime.lastError || !redirectUrl) {
          console.error("인증 실패:", chrome.runtime.lastError?.message);
          return;
        }
        const url = new URL(redirectUrl);
        const code = url.searchParams.get("code");
        if (code) {
          exchangeCodeForToken(code, code_verifier);
        }
      }
    );
  };
  const logout = (): void => {
    // 1. 로컬 상태와 저장소에서 토큰 제거
    setAccessToken(null);
    setIdToken(null);
    chrome.storage.local.remove(["accessToken"]);
    chrome.storage.local.remove(["idToken"]);

    // 2. Auth0 로그아웃 URL 생성
    const logoutUrl = new URL(`https://${AUTH_CONFIG.domain}/v2/logout`);
    logoutUrl.searchParams.append("client_id", AUTH_CONFIG.clientId);

    const returnToUrl = `https://${AUTH_CONFIG.domain}/`;

    // 3. 로그아웃 후 돌아갈 URL 지정 (Auth0 대시보드에 등록한 URL)
    logoutUrl.searchParams.append("returnTo", returnToUrl);

    // 4. 새 탭에서 로그아웃 URL을 열어 Auth0 세션 종료
    chrome.tabs.create({ url: logoutUrl.href, active: false }, (newTab) => {
      if (!newTab || !newTab.id) return;

      const tabId = newTab.id;

      // 리스너 함수 정의 (나중에 제거하기 위해 변수에 할당)
      const listener = (
        updatedTabId: number,
        changeInfo: chrome.tabs.TabChangeInfo,
        tab: chrome.tabs.Tab
      ) => {
        // 우리가 만든 탭이 맞고, 로딩이 완료되었으며, URL이 최종 목적지와 일치하는지 확인
        if (
          updatedTabId === tabId &&
          changeInfo.status === "complete" &&
          tab.url?.endsWith("auth0.com/")
        ) {
          // ✅ 조건이 충족되면 탭을 닫음
          chrome.tabs.remove(tabId);

          // ✅ 가장 중요: 사용이 끝난 리스너를 반드시 제거!
          chrome.tabs.onUpdated.removeListener(listener);
        }
      };

      // 탭 업데이트 이벤트 리스너 등록
      chrome.tabs.onUpdated.addListener(listener);
    });
  };

  return { accessToken, idToken, isLoading, login, logout };
}
