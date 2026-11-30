export const terrierRibbon = {
  src: '/home/terrier-ribbon.png',
  width: 2172,
  height: 724,
  sizes: '(max-width: 600px) calc(100vw - 32px), 398px',
} as const;

export const rankingTrophy = artwork('discover-trophy', 1448, 1086, '110px');

export const challengeStatArtwork = {
  progress: artwork('challenge-progress', 52, 52),
  todo: artwork('challenge-todo', 52, 52),
  completed: artwork('challenge-completed', 52, 52),
};

export const podiumArtwork = ([2, 1, 3] as const).map((place) => ({
  place,
  cup: artwork(`rank-${place}-cup`, 68, 77),
  medal: artwork(`rank-${place}-medal`, 32, 42),
}));

function artwork(name: string, width: number, height: number, sizes?: string) {
  return { src: `/home/${name}.png`, width, height, sizes };
}
