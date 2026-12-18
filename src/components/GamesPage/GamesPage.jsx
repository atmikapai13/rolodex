import './GamesPage.css'

// The page the game icon in the bottom-right toggle opens (#/games): a title and a list of links, centred on the screen.
// To add a game, add a line here.
const GAMES = [
  { name: 'TimeGuessr', url: 'https://timeguessr.com/' },
  { name: 'Redactle', url: 'https://redactle.net/' },
]

export default function GamesPage() {
  return (
    <main className="games-page">
      <section className="games-page__block">
        <h1>Games</h1>
        <ul>
          {GAMES.map((g) => (
            <li key={g.url}>
              <a href={g.url} target="_blank" rel="noopener noreferrer">
                {g.name}
              </a>
            </li>
          ))}
        </ul>
      </section>
    </main>
  )
}
