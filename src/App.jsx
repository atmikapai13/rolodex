import { useEffect, useSyncExternalStore } from 'react'
import Layout from './components/Layout/Layout'
import GamesPage from './components/GamesPage/GamesPage'
import MorphemePage from './components/MorphemePage/MorphemePage'
import PhrasesPage from './components/PhrasesPage/PhrasesPage'
import Welcome from './components/Welcome/Welcome'
import Home from './pages/Home'
import { uploadAdds } from './services/uploads'
import { whenBack } from './utils/whenBack'

const subscribe = (cb) => {
  window.addEventListener('hashchange', cb)
  return () => window.removeEventListener('hashchange', cb)
}
const currentHash = () => window.location.hash

export default function App() {
  // the bottom-right icons link to #/games, #/morpheme and #/notes; the browser's Back button returns.
  // #/new is the landing page, where a first visit starts (utils/welcome.js)
  const hash = useSyncExternalStore(subscribe, currentHash)
  const landing = hash.match(/^#\/new(?:\/(morpheme|notes|games))?$/)
  // what was written offline goes up as soon as it can
  useEffect(() => {
    uploadAdds()
    return whenBack(uploadAdds)
  }, [])
  return (
    <Layout>
      {landing ? <Welcome key={hash} only={landing[1]} /> : <Home />}
      {hash === '#/games' && <GamesPage />}
      {hash === '#/morpheme' && <MorphemePage />}
      {hash === '#/notes' && <PhrasesPage />}
    </Layout>
  )
}
