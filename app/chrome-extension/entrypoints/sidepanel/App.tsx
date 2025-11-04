import './App.css'
import McpManager from './McpManager'
import { Sidebar } from './Sidebar'

function App() {
  const isDarkMode = window.matchMedia('(prefers-color-scheme: dark)').matches;

  if (isDarkMode) {
    document.documentElement.classList.add('dark');
  } else {
    document.documentElement.classList.remove('dark');
  }

  return (
    <>
      <McpManager />
      <Sidebar /> 
    </>
  )
}

export default App
