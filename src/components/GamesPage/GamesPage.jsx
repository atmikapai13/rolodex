import './GamesPage.css'

// The page the game icon in the bottom-right toggle opens (#/games): titled lists of links, centred
// on the screen. To add a link, add a line to a section; to add a section, add a block.
const SECTIONS = [
  {
    title: 'Games',
    links: [
      { name: 'TimeGuessr', url: 'https://timeguessr.com/' },
      { name: 'Redactle', url: 'https://redactle.net/' },
    ],
  },
  {
    title: 'Other stuff',
    links: [{ name: 'Press Cuttings', url: 'https://huggingface.co/spaces/davanstrien/press-cuttings' }],
  },
]

export default function GamesPage() {
  return (
    <main className="games-page">
      <div className="games-page__block">
        {SECTIONS.map((section) => (
          <section key={section.title} className="games-page__section">
            <h1>{section.title}</h1>
            <ul>
              {section.links.map((l) => (
                <li key={l.url}>
                  <a href={l.url} target="_blank" rel="noopener noreferrer">
                    {l.name}
                  </a>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </main>
  )
}
