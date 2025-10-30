// import { useState } from 'react'
// import reactLogo from './assets/react.svg'
// import viteLogo from '/vite.svg'
import './App.css'
// import { ChatComponent } from './components/chat-component';
// import { useAuth } from './hooks/useAuth';
import LoginButton from './LoginButton'
import McpManager from './McpManager'

function App() {


  // const { accessToken, isLoading } = useAuth();

  // if (isLoading) {
  //   return <p>로딩 중...</p>;
  // }
  return (
    <>
      {/* {accessToken ? 
      : null} */}
      <McpManager />
      <LoginButton /> 
    </>
  )
}

export default App
