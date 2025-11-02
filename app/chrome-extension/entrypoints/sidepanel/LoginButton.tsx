import React from 'react';
import { useAuth } from './hooks/useAuth';
import { ChatComponent } from './components/chat-component';

const LoginButton: React.FC = () => {
  const { accessToken, idToken, isLoading, login, logout } = useAuth();

  if (isLoading) {
    return <p>로딩 중...</p>;
  }

  return (
    <div>
      {accessToken ? (
        <div>
          {idToken?.length ? <ChatComponent idToken={idToken}/> : null}
          <button onClick={logout}>로그아웃</button>
        </div>
      ) : (
        <button onClick={login}>로그인하기</button>
      )}
    </div>
  );
};

export default LoginButton;
