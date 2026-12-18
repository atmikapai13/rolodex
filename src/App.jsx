import { useSyncExternalStore } from 'react'
import Layout from './components/Layout/Layout'
import GamesPage from './components/GamesPage/GamesPage'
import Home from './pages/Home'

const subscribe = (cb) => {
  window.addEventListener('hashchange', cb)
  return () => window.removeEventListener('hashchange', cb)
}
const currentHash = () => window.location.hash

export default function App() {
  // the corner map links to #/games; the browser's Back button returns to the timeline
  const showGames = useSyncExternalStore(subscribe, currentHash) === '#/games'
  return (
    <Layout>
      <Home />
      {showGames && <GamesPage />}
    </Layout>
  )
}
