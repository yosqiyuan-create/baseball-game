// Two original teams. Names, logos and players are fictional.
export const TEAMS = {
  stripes: {
    key: 'stripes',
    name: '関西ストライプス',
    short: 'ストライプス',
    word: 'STRIPES',
    jersey: '#f7f6f1',       // white base
    pinstripe: '#141414',    // black pinstripes
    accent: '#f5c400',       // yellow
    dark: '#141414',         // black
    sleeve: '#141414',       // undershirt
    cap: '#141414', brim: '#141414', emblem: '#f5c400',
    helmet: '#141414',
    socks: '#141414', sockBand: '#f5c400',
    belt: '#141414',
    numFill: '#141414', numEdge: '#f5c400',
    wordFill: '#141414', wordEdge: '#f5c400',
    piping: null,
    art: { side: 'art/players/stripes_side', front: 'art/players/stripes_front', back: 'art/players/stripes_back' },
    batter: { name: '御堂 隼人', number: 24 },
    pitcher: { name: '雪村 創', number: 19 },
    numbers: [19, 39, 3, 4, 5, 6, 7, 8, 9],
  },
  titans: {
    key: 'titans',
    name: '東京タイタンズ',
    short: 'タイタンズ',
    word: 'TITANS',
    jersey: '#f7f6f1',
    pinstripe: null,
    accent: '#f26a0f',       // orange
    dark: '#141414',
    sleeve: '#141414',
    cap: '#141414', brim: '#141414', emblem: '#f26a0f',
    helmet: '#141414',
    socks: '#141414', sockBand: '#f26a0f',
    belt: '#141414',
    numFill: '#141414', numEdge: '#f26a0f',
    wordFill: '#141414', wordEdge: '#f26a0f',
    piping: '#f26a0f',       // orange and black trim on collar and sleeves
    art: { side: 'art/players/titans_side', front: 'art/players/titans_front', back: 'art/players/titans_back' },
    batter: { name: '鷹宮 蓮', number: 25 },
    pitcher: { name: '天城 颯', number: 18 },
    numbers: [18, 27, 3, 4, 5, 6, 7, 8, 9],
  },
};
