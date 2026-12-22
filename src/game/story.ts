import type { GameState } from './state';

// ───────────── 記憶（ストーリー） ─────────────
export interface MemoryDef {
  id: string;
  title: string;
  text: string;
  hint: string;
}

export const MEMORIES: MemoryDef[] = [
  {
    id: 'wake',
    title: '目覚め',
    text: '冷たい風の中で目を覚ました。ここがどこなのか、自分が誰なのか、何も思い出せない。ただ胸の奥で、小さな光が脈打っている。',
    hint: '旅の始まり',
  },
  {
    id: 'mina',
    title: '地図売りのミナ',
    text: '「昔、この世界には星を見守る民がいたのさ」ミナはそう言って笑った。「塔と祠は、その民が残した眠りの灯り。あんたの石版が、きっと道を教えてくれる」',
    hint: 'ミナと話す',
  },
  {
    id: 'glide',
    title: '空をゆく',
    text: '風が背中を押した。翼の布が空気をはらみ、世界が足もとに広がる。懐かしい気がした。——この空を、前にも飛んだことがある。',
    hint: '初めて滑空する',
  },
  {
    id: 'fight',
    title: '荒くれ者たち',
    text: '野営地を根城にするコボルドたちは、星のかけらを狙っていた。かけらは人の記憶と同じ。集まるほど、強く輝く。',
    hint: 'コボルドを3体倒す',
  },
  {
    id: 'tower1',
    title: '星見の塔',
    text: '塔が目を覚ますと、遠くの景色の輪郭が少しだけ鮮やかになった。星見の民は、世界の脈を数えながら暮らしていたという。',
    hint: '観測塔を1つ起動する',
  },
  {
    id: 'shrine1',
    title: '祠の声',
    text: '祠の奥の光は、誰かの声のようだった。『忘れてしまっても構わない。それでも、歩き続けてくれ』。声は温かくて、少し寂しかった。',
    hint: '祠を1つクリアする',
  },
  {
    id: 'seeds',
    title: '願いの綿毛',
    text: '光る綿毛は、星見の民の子どもたちが願いを託した種だという。風に乗って、今も世界のどこかで瞬いている。',
    hint: '光る綿毛を6個集める',
  },
  {
    id: 'cook',
    title: '焚き火の味',
    text: '焚き火のそばで食べた温かい料理。味の記憶はあるのに、誰と食べたのかが思い出せない。それでも、不思議と涙が出そうになった。',
    hint: '料理を作って食べる',
  },
  {
    id: 'tower2',
    title: '結ばれた塔',
    text: '二つの塔が光でつながり、地図の余白に細い線が走った。空の向こうに、まだ見ぬ大きな影が揺れている。',
    hint: '観測塔を2つ起動する',
  },
  {
    id: 'boss',
    title: '星喰いの荒神',
    text: '祭壇の闇が裂け、星を食らう荒神ヴェルドラが目を覚ました。巨棍の叩きつけは大地を揺らし、星屑の角冠は青白く光った。倒れた今、胸の光は静かに、けれど確かに満ちていく。——第一章の旅は、ここで完結する。',
    hint: '星喰いの荒神を倒す',
  },
  {
    id: 'horse',
    title: '馬との旅',
    text: '笛の音に耳を澄ますと、遠くで草をはむ馬がこちらを向いた。背に乗れば、風の色が変わる。世界は広い。だが馬がいれば、山も川も、ただの遠回りにはならない。',
    hint: '馬に乗る',
  },
  {
    id: 'bowmem',
    title: '弓の記憶',
    text: 'つるを引く指に、覚えのある震え。射た矢の軌道が、身体の方が先に知っていた。失くしたはずの記憶は、血の中に静かに残っているらしい。',
    hint: '弓を手に入れる',
  },
  {
    id: 'desert',
    title: '灼砂の荒野',
    text: '昼の砂漠は、白い光に満ちていた。熱気の中を歩くたび、星見の民がなぜ砂漠に装束を残したのかが分かった気がする。影は、自分の足もとにしかなかった。',
    hint: '灼砂の荒野を訪れる',
  },
  {
    id: 'snow',
    title: '凍える山',
    text: '雪の稜線に立つと、息が白く凍った。寒さに震えながらも空は澄み、世界の果てまで見渡せた。千年の風は、ここでも同じ音を立てていた。',
    hint: '灰嶺山脈の高地に立つ',
  },
  {
    id: 'final',
    title: '星のかけら',
    text: '四つのかけらが胸の光と響き合った。全てを思い出したわけじゃない。けれど、行くべき場所は分かる。——旅は、まだ続く。',
    hint: '塔2つと祠4つを達成する',
  },
];

// ───────────── 冒険記録（クエスト） ─────────────
export interface QuestView {
  id: string;
  title: string;
  desc: string;
  done: boolean;
  main: boolean;
  progress?: string;
  target?: { x: number; z: number; label: string };
}

interface Ctx {
  gs: GameState;
  towers: { x: number; z: number; active: boolean; name: string }[];
  shrines: { x: number; z: number; done: boolean; name: string }[];
  npc: { x: number; z: number };
  boss: { x: number; z: number };
  horses: { x: number; z: number; owned: boolean }[];
  from: { x: number; z: number };
  weaponKinds: number;
}

export function buildQuests(c: Ctx): QuestView[] {
  const { gs } = c;
  const d = (x: number, z: number) => Math.hypot(x - c.from.x, z - c.from.z);
  const nearTower = c.towers.filter((t) => !t.active).sort((a, b) => d(a.x, a.z) - d(b.x, b.z))[0];
  const nearShrine = c.shrines.filter((s) => !s.done).sort((a, b) => d(a.x, a.z) - d(b.x, b.z))[0];
  const tgtT = nearTower ? { x: nearTower.x, z: nearTower.z, label: nearTower.name } : undefined;
  const tgtS = nearShrine ? { x: nearShrine.x, z: nearShrine.z, label: nearShrine.name } : undefined;

  const main: QuestView[] = [
    {
      id: 'q_mina',
      title: '地図売りのミナに話しかける',
      desc: '台地のたき火のそばにいる老婆に話しかけよう。（Eキー）',
      done: !!gs.flags.metMina,
      main: true,
      target: { x: c.npc.x, z: c.npc.z, label: '地図売りのミナ' },
    },
    {
      id: 'q_glide',
      title: '台地から空へ飛び出す',
      desc: '台地の縁から飛び降り、空中でSpaceを押すとパラセールで滑空できる。',
      done: !!gs.flags.glided,
      main: true,
      target: tgtT,
    },
    {
      id: 'q_tower1',
      title: '観測塔を起動する',
      desc: '塔の壁に向かって進むとよじ登れる。頂上でEキーを押して起動しよう。',
      done: gs.towers >= 1,
      main: true,
      target: tgtT,
    },
    {
      id: 'q_shrine1',
      title: '祠の試練に挑む',
      desc: '祠の入口でEキー。中から現れる試練を乗り越えよう。',
      done: gs.shrines >= 1,
      main: true,
      target: tgtS,
    },
    {
      id: 'q_tower2',
      title: 'もう一つの観測塔を起動する',
      desc: 'ふたつの塔がつながると、世界の地図が大きく開ける。',
      done: gs.towers >= 2,
      main: true,
      target: tgtT,
    },
    {
      id: 'q_shrine4',
      title: 'すべての祠をめぐる',
      desc: '星のかけらを4つ集めよう。',
      done: gs.shrines >= 4,
      main: true,
      progress: `${gs.shrines}/4`,
      target: tgtS,
    },
  ];
  const preBoss = main.every((m) => m.done);
  const bossDown = !!gs.flags.bossDown;
  main.push({
    id: 'q_boss',
    title: '星喰いの荒神に挑む',
    desc: preBoss
      ? bossDown
        ? '荒神は倒れた。星のかけらの光が、世界を照らし返した。'
        : '北の星喰いの祭壇へ。荒神ヴェルドラとの決戦が待っている。爆弾（B）と時間停止（V）も試してみよう。'
      : '塔2つと祠4つを巡り終えると、北の祭壇で何かが目を覚ます。',
    done: bossDown,
    main: true,
    target: preBoss && !bossDown ? { x: c.boss.x, z: c.boss.z, label: '星喰いの祭壇' } : undefined,
  });
  main.push({
    id: 'q_end',
    title: '胸の光に耳をすます',
    desc: bossDown ? '第一章 完。旅は、まだ続く。' : '塔と祠を巡り、荒神を倒したとき、何かが満ちる。',
    done: bossDown,
    main: true,
  });

  // ── 第二章（荒神撃破後の旅） ──
  const nearHorse = [...c.horses].sort((a, b) => d(a.x, a.z) - d(b.x, b.z))[0];
  const ch2: QuestView[] = [
    {
      id: 'q2_horse',
      title: '馬に乗る',
      desc: '調教済みの馬は台地の西と東の平野にいる。野生馬はしゃがんでそっと近づこう。笛（X）で呼べる。',
      done: !!gs.flags.rodeHorse,
      main: true,
      target: nearHorse ? { x: nearHorse.x, z: nearHorse.z, label: '馬' } : undefined,
    },
    {
      id: 'q2_bow',
      title: '弓を手に入れる',
      desc: '弓兵コボルドの落とし物か、ミナの店で買える。T長押しで構え、クリックで射る。',
      done: !!gs.flags.hasBow,
      main: true,
      target: { x: c.npc.x, z: c.npc.z, label: 'ミナの店' },
    },
    {
      id: 'q2_desert',
      title: '灼砂の荒野を訪れる',
      desc: '南東の低地。昼は灼けるような暑さだ。耐暑の装備か、氷結の実のシャーベットを。',
      done: !!gs.flags.visitedDesert,
      main: true,
      target: { x: 185, z: 195, label: '灼砂の荒野' },
    },
    {
      id: 'q2_snow',
      title: '灰嶺山脈の高地に立つ',
      desc: '南北の雪の山々。標高が高いほど凍える。防寒具と唐辛子スープで備えよう。',
      done: !!gs.flags.visitedSnow,
      main: true,
      target: { x: 0, z: -318, label: '灰嶺山脈' },
    },
  ];
  main.push(...ch2);

  const sub: QuestView[] = [
    {
      id: 's_seeds',
      title: '光る綿毛を集める',
      desc: '木のそばで瞬く綿毛を探そう。',
      done: gs.seeds >= gs.totalSeeds,
      main: false,
      progress: `${gs.seeds}/${gs.totalSeeds}`,
    },
    {
      id: 's_kills',
      title: 'コボルドを退治する',
      desc: '野営地を荒らす連中を倒そう。',
      done: gs.kills >= gs.totalEnemies,
      main: false,
      progress: `${gs.kills}/${gs.totalEnemies}`,
    },
    {
      id: 's_cook',
      title: '焚き火で料理を作る',
      desc: '食材を持って焚き火に近づき、Eキーで料理しよう。',
      done: !!gs.flags.cooked,
      main: false,
    },
    {
      id: 's_shop',
      title: 'ミナの店で買い物をする',
      desc: '台地の屋台でEキー。ルピーは敵や宝箱から手に入る。売ることもできる。',
      done: !!gs.flags.bought,
      main: false,
    },
    {
      id: 's_armor',
      title: '防具を3つ身につける',
      desc: 'Tabの「防具」タブで装備切替。防御力と耐寒・耐暑が付く。',
      done: Object.values(gs.armorEquipped).filter(Boolean).length >= 3,
      main: false,
      progress: `${Object.values(gs.armorEquipped).filter(Boolean).length}/3`,
    },
    {
      id: 's_weapon',
      title: '3種類の武器を手にする',
      desc: '野外や野営地に武器が落ちている。',
      done: c.weaponKinds >= 3,
      main: false,
      progress: `${Math.min(3, c.weaponKinds)}/3`,
    },
  ];
  return [...main, ...sub];
}
