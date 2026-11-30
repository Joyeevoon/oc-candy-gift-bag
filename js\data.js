// All palettes, candy catalogue, backgrounds and preset characters for 可DIY 自推糖果礼品袋.

export const BAG_SOLID = [
  { id: 'custard', name: '奶黄', c: '#FFEFA8' },
  { id: 'sakura', name: '樱花粉', c: '#FFD3DF' },
  { id: 'peach', name: '蜜桃乌龙', c: '#FFD9C4' },
  { id: 'mint', name: '薄荷苏打', c: '#C9F1DE' },
  { id: 'sky', name: '晴空蓝', c: '#CBE5FF' },
  { id: 'lavender', name: '薰衣草', c: '#E0D6FF' },
  { id: 'milk', name: '牛奶白', c: '#FFF8EE' },
  { id: 'matcha', name: '抹茶拿铁', c: '#DDEDC2' },
  { id: 'coral', name: '珊瑚果冻', c: '#FFCCC4' },
  { id: 'taro', name: '香芋奶昔', c: '#EAD1F3' },
  { id: 'lemon', name: '柠檬气泡', c: '#F9F5A8' },
  { id: 'glacier', name: '冰川薄荷', c: '#CFF3F4' },
];

export const BAG_GRAD = [
  { id: 'g-caramel', name: '焦糖奶霜', a: '#FFF3B8', b: '#F5C98A' },
  { id: 'g-strawmilk', name: '草莓牛奶', a: '#FFC9DA', b: '#FFF6E6' },
  { id: 'g-dream', name: '晴空梦境', a: '#CFE6FF', b: '#F2D3FF' },
  { id: 'g-soda', name: '柠檬薄荷', a: '#CDF3DD', b: '#FBF5A6' },
  { id: 'g-sunset', name: '蜜桃晚霞', a: '#FFD2BF', b: '#E3D3FF' },
  { id: 'g-sakura', name: '樱花汽水', a: '#FFD6E4', b: '#CCEFF6' },
];

export const BOW = [
  { id: 'cream', name: '奶油黄', c: '#F5D77A' },
  { id: 'caramel', name: '焦糖棕', c: '#C07E3E' },
  { id: 'cherry', name: '樱桃红', c: '#E2445C' },
  { id: 'berry', name: '草莓粉', c: '#F59AB5' },
  { id: 'apricot', name: '杏橙', c: '#F5A073' },
  { id: 'mint', name: '薄荷绿', c: '#8ED9B8' },
  { id: 'sky', name: '天空蓝', c: '#8EC5F0' },
  { id: 'royal', name: '宝石蓝', c: '#4A6FD8' },
  { id: 'lilac', name: '丁香紫', c: '#B9A2EE' },
  { id: 'cocoa', name: '可可棕', c: '#6B3F25' },
  { id: 'champagne', name: '香槟金', c: '#D8B46A' },
  { id: 'pearl', name: '珍珠白', c: '#FFFBF2' },
];

const FRUIT = [
  ['strawberry', '草莓', '#FF4D63'], ['orange', '香橙', '#FF9A3C'], ['lemon', '柠檬', '#FFDA3D'],
  ['apple', '青苹果', '#7AD65A'], ['soda', '蓝莓', '#4D9EFF'], ['grape', '葡萄', '#A66BFF'],
  ['peach', '白桃', '#FF8FBF'], ['clear', '水晶白', '#EEF3FF'],
];

// kind → how the scene builds it.  r = collision radius
export const CANDY = [
  {
    id: 'straw', name: '冻干草莓', en: 'Freeze-dried', items: [
      { id: 'straw-dark', name: '巧克力草莓', mesh: 'StrawDark', r: 0.085 },
      { id: 'straw-matcha', name: '抹茶巧克力草莓', mesh: 'StrawMatcha', r: 0.085 },
      { id: 'straw-white', name: '白巧克力草莓', mesh: 'StrawWhite', r: 0.085 },
    ],
  },
  {
    id: 'bear', name: '小熊软糖', en: 'Gummy Bear',
    items: FRUIT.map(([k, n, c]) => ({ id: 'bear-' + k, name: n + '小熊', mesh: 'GummyBear', r: 0.085, color: c, look: 'gummy' })),
  },
  {
    id: 'wrap', name: '水果糖', en: 'Fruit Candy',
    items: FRUIT.map(([k, n, c]) => ({ id: 'wrap-' + k, name: n + '水果糖', mesh: 'Wrap', r: 0.09, color: c, look: 'wrap' })),
  },
  {
    id: 'boba', name: '爆爆珠', en: 'Popping Boba',
    items: [
      ['strawberry', '草莓', '#FF5A78'], ['mango', '芒果', '#FFB730'], ['apple', '青苹果', '#8BE05A'], ['curacao', '蓝柑', '#3FB7FF'],
      ['grape', '葡萄', '#9C6BFF'], ['lychee', '荔枝', '#FFE6EE'], ['peach', '蜜桃', '#FF9C9C'], ['passion', '百香果', '#FFD84A'],
    ].map(([k, n, c]) => ({ id: 'boba-' + k, name: n + '爆珠', mesh: 'Boba', r: 0.05, color: c, look: 'boba', pop: true })),
  },
  {
    id: 'marsh', name: '棉花糖', en: 'Marshmallow', items: [
      { id: 'marsh-white', name: '原味棉花糖', mesh: 'Marshmallow', r: 0.09, color: '#FFFFFF', color2: '#FFFFFF' },
      { id: 'marsh-pink', name: '草莓扭扭', mesh: 'Marshmallow', r: 0.09, color: '#FFFFFF', color2: '#FF9EBB' },
      { id: 'marsh-blue', name: '蓝莓扭扭', mesh: 'Marshmallow', r: 0.09, color: '#FFFFFF', color2: '#8EC8FF' },
      { id: 'marsh-yellow', name: '香蕉扭扭', mesh: 'Marshmallow', r: 0.09, color: '#FFFFFF', color2: '#FFE07A' },
      { id: 'marsh-mint', name: '薄荷扭扭', mesh: 'Marshmallow', r: 0.09, color: '#FFFFFF', color2: '#9BE7C4' },
    ].map((o) => ({ ...o, look: 'marsh' })),
  },
  {
    id: 'lolli', name: '棒棒糖', en: 'Lollipop', items: [
      { id: 'lolli-straw', name: '草莓螺旋', color: '#FF7FA6', color2: '#FFFFFF', color3: '#FF7FA6' },
      { id: 'lolli-rainbow', name: '彩虹螺旋', color: '#FF7F9E', color2: '#FFE07A', color3: '#7EC8FF' },
      { id: 'lolli-blue', name: '蓝莓螺旋', color: '#7EB8FF', color2: '#FFFFFF', color3: '#B79CFF' },
      { id: 'lolli-lemon', name: '柠檬螺旋', color: '#FFD84A', color2: '#FFFFFF', color3: '#FFA94A' },
      { id: 'lolli-matcha', name: '抹茶螺旋', color: '#9BD27A', color2: '#FFFDF0', color3: '#9BD27A' },
    ].map((o) => ({ ...o, mesh: 'Lolli', r: 0.15, look: 'lolli' })),
  },
  {
    id: 'choc', name: '巧克力', en: 'Chocolate', items: [
      { id: 'choc-heart-milk', name: '牛奶爱心', mesh: 'ChocHeart', r: 0.1, color: '#7A4325' },
      { id: 'choc-heart-ruby', name: '红宝石爱心', mesh: 'ChocHeart', r: 0.1, color: '#E77E9A' },
      { id: 'choc-bar-dark', name: '黑巧方块', mesh: 'ChocBar', r: 0.1, color: '#4A2616' },
      { id: 'choc-bar-white', name: '白巧方块', mesh: 'ChocBar', r: 0.1, color: '#FFF1D6' },
      { id: 'choc-truffle', name: '可可松露', mesh: 'ChocTruffle', r: 0.068, color: '#5A2F1A' },
      { id: 'choc-truffle-matcha', name: '抹茶松露', mesh: 'ChocTruffle', r: 0.068, color: '#8DB766' },
    ].map((o) => ({ ...o, look: 'choc' })),
  },
  {
    id: 'star', name: '星星装饰', en: 'Little Stars', items: [
      { id: 'star-gold', name: '金色星星', color: '#FFD15C', metal: 0.75 },
      { id: 'star-silver', name: '银色星星', color: '#E8EEF6', metal: 0.8 },
      { id: 'star-pink', name: '粉色星星', color: '#FFA6C9', metal: 0.3 },
      { id: 'star-blue', name: '蓝色星星', color: '#9CCBFF', metal: 0.3 },
      { id: 'star-lilac', name: '紫色星星', color: '#C9AEFF', metal: 0.3 },
      { id: 'star-holo', name: '镭射星星', color: '#FFFFFF', metal: 0.5, holo: true },
    ].map((o) => ({ ...o, mesh: 'Star', r: 0.07, look: 'star' })),
  },
  {
    id: 'glitter', name: '闪闪糖粉', en: 'Edible Glitter', items: [
      { id: 'glit-gold', name: '香槟金粉', colors: ['#FFE6A0', '#FFD15C', '#FFF6D8'] },
      { id: 'glit-silver', name: '月光银粉', colors: ['#FFFFFF', '#DDE6F2', '#C7D3E6'] },
      { id: 'glit-pink', name: '樱花粉钻', colors: ['#FFC2D8', '#FF8FB8', '#FFFFFF'] },
      { id: 'glit-rainbow', name: '彩虹糖粉', colors: ['#FF8FB8', '#FFE07A', '#8EE6B8', '#8EC5FF', '#C9A8FF'] },
      { id: 'glit-blue', name: '星河蓝粉', colors: ['#A8D8FF', '#7AB8FF', '#FFFFFF'] },
      { id: 'glit-pearl', name: '珠光白粉', colors: ['#FFFDF6', '#FFEFF6', '#EFF6FF'] },
    ].map((o) => ({ ...o, glitter: true })),
  },
];

// (plain loops: Object.fromEntries / flatMap are newer than the oldest WebView the mini-tool supports)
export const CANDY_BY_ID = {};
CANDY.forEach((g) => g.items.forEach((i) => { CANDY_BY_ID[i.id] = Object.assign({}, i, { group: g.id }); }));

export const CARD_COLORS = [
  { id: 'white', name: '奶油白', c: '#FFFDF7', ink: '#7A5233', line: '#EBDDC4' },
  { id: 'pink', name: '樱花粉', c: '#FFE3EB', ink: '#A2445E', line: '#F7C3D2' },
  { id: 'yellow', name: '奶黄', c: '#FFF2C2', ink: '#8A5A22', line: '#F2D98E' },
  { id: 'blue', name: '天空蓝', c: '#DDEEFF', ink: '#3A5F93', line: '#B9D6F5' },
  { id: 'green', name: '薄荷绿', c: '#DDF5E8', ink: '#3D7A5C', line: '#B7E6CC' },
  { id: 'purple', name: '薰衣草', c: '#EDE4FF', ink: '#6A4CA3', line: '#D3C4F7' },
  { id: 'kraft', name: '牛皮纸', c: '#E2C9A3', ink: '#5B3A1E', line: '#CDAF84' },
];

export const CARD_FONTS = [
  { id: 'Ma Shan Zheng', name: '毛笔行楷' },
  { id: 'Long Cang', name: '手写草书' },
  { id: 'ZCOOL KuaiLe', name: '可爱圆体' },
  { id: 'Zhi Mang Xing', name: '飘逸行书' },
  { id: 'Great Vibes', name: 'Script 花体' },
  { id: 'Dancing Script', name: 'Dancing 手写' },
];

export const BG = {  // one of each kind per preset character, in that character's colours
  dots: [
    { id: 'dot-columbina', char: 'columbina', name: '哥伦比娅', a: '#F6EEFF', b: '#E3CCF5' },
    { id: 'dot-xiao', char: 'xiao', name: '魈', a: '#E9F6F2', b: '#BFE4D9' },
    { id: 'dot-furina', char: 'furina', name: '芙宁娜', a: '#EEF4FF', b: '#C6D7FF' },
    { id: 'dot-venti', char: 'venti', name: '温迪', a: '#EEFAF3', b: '#BFEAD2' },
    { id: 'dot-zhongli', char: 'zhongli', name: '钟离', a: '#FBF1E1', b: '#EAC995' },
    { id: 'dot-ayato', char: 'ayato', name: '神里绫人', a: '#F1F4FD', b: '#CED8F2' },
    { id: 'dot-wanderer', char: 'wanderer', name: '流浪者', a: '#EFEDFC', b: '#C8C1F0' },
    { id: 'dot-hutao', char: 'hutao', name: '胡桃', a: '#FFF0EE', b: '#F7C1BE' },
    { id: 'dot-sandrone', char: 'sandrone', name: '桑多涅', a: '#F4F5F8', b: '#D4D8E1' },
    { id: 'dot-lumine', char: 'lumine', name: '荧', a: '#FFF9EA', b: '#F1DEAC' },
  ],
  solid: [
    { id: 'solid-columbina', char: 'columbina', name: '哥伦比娅', a: '#F1E8FB' },
    { id: 'solid-xiao', char: 'xiao', name: '魈', a: '#E2F2ED' },
    { id: 'solid-furina', char: 'furina', name: '芙宁娜', a: '#E5EEFF' },
    { id: 'solid-venti', char: 'venti', name: '温迪', a: '#E3F6EB' },
    { id: 'solid-zhongli', char: 'zhongli', name: '钟离', a: '#F6E7D0' },
    { id: 'solid-ayato', char: 'ayato', name: '神里绫人', a: '#E7ECFA' },
    { id: 'solid-wanderer', char: 'wanderer', name: '流浪者', a: '#E5E2F8' },
    { id: 'solid-hutao', char: 'hutao', name: '胡桃', a: '#FCE5E3' },
    { id: 'solid-sandrone', char: 'sandrone', name: '桑多涅', a: '#ECEEF2' },
    { id: 'solid-lumine', char: 'lumine', name: '荧', a: '#FBF3DD' },
  ],
  grad: [
    { id: 'grad-columbina', char: 'columbina', name: '哥伦比娅', a: '#FBF2FF', b: '#D9C1F0' },
    { id: 'grad-xiao', char: 'xiao', name: '魈', a: '#EAF8F3', b: '#D6D2EE' },
    { id: 'grad-furina', char: 'furina', name: '芙宁娜', a: '#F5F9FF', b: '#BCD0F8' },
    { id: 'grad-venti', char: 'venti', name: '温迪', a: '#F3FCF6', b: '#BDE6DE' },
    { id: 'grad-zhongli', char: 'zhongli', name: '钟离', a: '#FFF6E6', b: '#DFB77C' },
    { id: 'grad-ayato', char: 'ayato', name: '神里绫人', a: '#F7F9FF', b: '#C6D0EF' },
    { id: 'grad-wanderer', char: 'wanderer', name: '流浪者', a: '#F3F1FF', b: '#BBB1EA' },
    { id: 'grad-hutao', char: 'hutao', name: '胡桃', a: '#FFF4F1', b: '#EFABA9' },
    { id: 'grad-sandrone', char: 'sandrone', name: '桑多涅', a: '#FBFBFD', b: '#CBD0DB' },
    { id: 'grad-lumine', char: 'lumine', name: '荧', a: '#FFFCF1', b: '#ECD6A2' },
  ],
  stripe: [
    { id: 'st-columbina', char: 'columbina', name: '哥伦比娅', a: '#FAF5FF', b: '#EADCF8' },
    { id: 'st-xiao', char: 'xiao', name: '魈', a: '#F1FAF7', b: '#CDEBE2' },
    { id: 'st-furina', char: 'furina', name: '芙宁娜', a: '#F5F8FF', b: '#D3E0FF' },
    { id: 'st-venti', char: 'venti', name: '温迪', a: '#F3FBF6', b: '#D0EFDD' },
    { id: 'st-zhongli', char: 'zhongli', name: '钟离', a: '#FBF2E3', b: '#EDD3AA' },
    { id: 'st-ayato', char: 'ayato', name: '神里绫人', a: '#F5F7FD', b: '#DBE2F6' },
    { id: 'st-wanderer', char: 'wanderer', name: '流浪者', a: '#F4F2FD', b: '#D5CFF3' },
    { id: 'st-hutao', char: 'hutao', name: '胡桃', a: '#FFF4F2', b: '#F8CFCC' },
    { id: 'st-sandrone', char: 'sandrone', name: '桑多涅', a: '#F6F7FA', b: '#DCE0E7' },
    { id: 'st-lumine', char: 'lumine', name: '荧', a: '#FFFAEE', b: '#F2E2BA' },
  ],
};

// Preset characters. theme: main colour that tints bubble + UI; bag/bow: their matched candy-bag look.
// lines: their own voice, mixed into the shared pool (shared lines never assume looks, so they fit uploads too).
export const CHARS = [
  { id: 'columbina', name: '哥伦比娅', src: 'assets/oc-columbina.webp', theme: '#B85AA8', bag: ['#EBDDFF', '#EBDDFF'], bow: '#C3A6F0',
    lines: ['啦啦啦～要听我唱一首歌吗？', '闭着眼睛，也知道是你在戳我哦。', '嘘…我在做一个甜甜的梦。', '翅膀被压到啦…轻一点嘛。'] },
  { id: 'columbina2', name: '哥伦比娅2', src: 'assets/oc-columbina2.webp', theme: '#B85AA8', bag: ['#E6D8FF', '#F3E6FF'], bow: '#B79AEE', bgAs: 'columbina',
    lines: ['让我出去嘛～袋子外面好像有好吃的！', '我贴着袋子，你也贴过来好不好？', '啦啦啦～隔着袋子也能听见我唱歌吗？', '翅膀好挤…不过这里很暖和。'] },
  { id: 'xiao', name: '魈', src: 'assets/oc-xiao.webp', theme: '#2F9584', bag: ['#CDEFE6', '#E6DDF6'], bow: '#4FB3A4',
    lines: ['……别戳。', '糖？……我只吃杏仁豆腐。', '这种袋子，困不住我。', '有事，喊我的名字就好。'] },
  { id: 'furina', name: '芙宁娜', src: 'assets/oc-furina.webp', theme: '#3F63C9', bag: ['#D3E6FF', '#D3E6FF'], bow: '#8EB8F0',
    lines: ['这可是一场盛大的演出！', '哼哼，戳我之前要先买票哦！', '再给本小姐加一块小蛋糕！', '观众们，掌声在哪里？'] },
  { id: 'venti', name: '温迪', src: 'assets/oc-venti.webp', theme: '#2FA37A', bag: ['#CFF1DF', '#CFF1DF'], bow: '#7CD3B0',
    lines: ['诶嘿！', '要是再来一瓶苹果酒就更好啦～', '我给你唱首歌吧？', '风儿说，这袋糖是送给你的～'] },
  { id: 'zhongli', name: '钟离', src: 'assets/oc-zhongli.webp', theme: '#B07028', bag: ['#F7DDB0', '#F7DDB0'], bow: '#D99A3E',
    lines: ['糖分适量，有益身心。', '契约既成，不可反悔。', '这袋糖……先记在账上吧。', '品糖，亦如品茶，需慢。'] },
  { id: 'ayato', name: '神里绫人', src: 'assets/oc-ayato.webp', theme: '#5F74C4', bag: ['#DCE6FA', '#DCE6FA'], bow: '#9FB3E8',
    lines: ['神里家的待客之道，可不能怠慢。', '这袋糖，就当作社奉行的谢礼吧。', '偷吃糖的事，请别告诉绫华。', '戳我之前，不如先陪我下一局棋？'] },
  { id: 'wanderer', name: '流浪者', src: 'assets/oc-wanderer.webp', theme: '#5848B5', bag: ['#DCD8FA', '#DCD8FA'], bow: '#7D6BD6',
    lines: ['哼，无聊。', '再戳一下试试？', '……帽子不许碰。', '别误会，我才不是喜欢糖。'] },
  { id: 'hutao', name: '胡桃', src: 'assets/oc-hutao.webp', theme: '#C8364A', bag: ['#FFD3D2', '#FFD3D2'], bow: '#E2445C',
    lines: ['嘿嘿，往生堂堂主驾到！', '要不要办张会员卡？买一送一哦～', '戳我？小心我吓你一跳——哇！', '这袋糖，本堂主收下啦！'] },
  { id: 'sandrone', name: '桑多涅', src: 'assets/oc-sandrone.webp', theme: '#5A6886', bag: ['#F2F3F7', '#F2F3F7'], bow: '#B9BEC9',
    lines: ['别碰我，也别碰我的机偶。', '哼，我可不是谁的女仆。', '这只袋子的结构……倒是挺精巧的。', '再戳一下，我就让机偶来处理你。'] },
  { id: 'lumine', name: '荧', src: 'assets/oc-lumine.webp', theme: '#C3923A', bag: ['#FFF0D2', '#FFF0D2'], bow: '#E9C77A',
    lines: ['旅途中也要甜甜的。', '派蒙要是看到这些糖，一定会馋哭的。', '我在找我的哥哥……你见过他吗？', '这朵小花，是在路边捡的哦。'] },
];
// background of a given kind that matches a character
export const bgFor = (type, charId) => (BG[type] || []).find((b) => b.char === charId) || null;
export const CHAR_BY_ID = {};
CHARS.forEach((c) => { CHAR_BY_ID[c.id] = c; });

// free without following the author (drawn at random once; 哥伦比娅 is the default so she stays free)
export const FREE_CHARS = ['columbina', 'venti'];
// candy groups that need the follow gift
export const LOCKED_GROUPS = ['star', 'glitter', 'boba'];
