import { useSyncExternalStore } from 'react'
import Layout from './components/Layout/Layout'
import GamesPage from './components/GamesPage/GamesPage'
import MorphemePage from './components/MorphemePage/MorphemePage'
import Home from './pages/Home'

const subscribe = (cb) => {
  window.addEventListener('hashchange', cb)
  return () => window.removeEventListener('hashchange', cb)
}
const currentHash = () => window.location.hash

export default function App() {
  // the bottom-right icons link to #/games and #/morpheme; the browser's Back button returns
  const hash = useSyncExternalStore(subscribe, currentHash)
  return (
    <Layout>
      <Home />
      {hash === '#/games' && <GamesPage />}
      {hash === '#/morpheme' && <MorphemePage />}
    </Layout>
  )
}
