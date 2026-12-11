// Checked
export type Category = {
  id: string;
  name: string;
  internalValue?: string;
  description: string;
  color: string;
  order: number;
  visible: boolean;
};

export type Challenge = {
  id: string;
  title: string;
  summary: string;
  description?: string;
  author?: string;
  fileUrl?: string;
  attachmentName?: string;
  categoryId: string;
  points: number;
  solves: number;
  difficulty: 'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED';
  solved?: boolean;
  locked?: boolean;
  requiredChallenges?: string[];
  tags: string[];
  instanceSlug?: string;
  usesVm?: boolean;
  connectionType?: 'HTTP' | 'TCP';
  connectionUrl?: string;
};

export const event = {
  name: 'KCTF 2026',
  season: 'K.knock internal CTF',
  startsAt: '2026-12-10T10:00:00+09:00',
  endsAt: '2026-12-13T22:00:00+09:00',
  status: 'REGISTRATION OPEN',
};

export const defaultCategories: (Category & { key: string })[] = [
  {
    id: '7eb4d8e3-2dc9-421c-bbe8-e61f1b79d17b',
    name: 'Web',
    key: 'web',
    description: '웹 서비스의 경계를 읽고, 입력과 신뢰 사이의 틈을 공략합니다.',
    color: '#4de0a7',
    order: 1,
    visible: true,
  },
  {
    id: '75d86ef2-0f01-45d5-94d4-8703829e8e96',
    name: 'Pwnable',
    key: 'pwn',
    description: '메모리, 실행 흐름, 시스템의 가장 낮은 층을 장악합니다.',
    color: '#76f2c1',
    order: 2,
    visible: true,
  },
  {
    id: '69dbea18-07b7-41a5-be01-bd0119294972',
    name: 'Reversing',
    key: 'rev',
    description: '바이너리의 흔적을 되짚어 숨겨진 의도를 복원합니다.',
    color: '#39c690',
    order: 3,
    visible: true,
  },
  {
    id: 'af900377-cf95-4c6b-9bf8-97ddd3e47046',
    name: 'Cryptography',
    key: 'crypto',
    description: '수학적 약점과 구현의 실수를 찾아 암호를 해독합니다.',
    color: '#20a878',
    order: 4,
    visible: true,
  },
  {
    id: '660cbacd-3aa7-4ea3-8c5e-415180eadd27',
    name: 'AI Security',
    key: 'ai',
    description: '모델과 에이전트의 새로운 공격 표면을 분석합니다.',
    color: '#8fffd3',
    order: 5,
    visible: true,
  },
  {
    id: '4eaf527c-06a2-4796-ae3d-bd64023c304a',
    name: 'Web3',
    key: 'web3',
    description: '스마트 컨트랙트와 온체인 로직의 허점을 찾습니다.',
    color: '#5ceab0',
    order: 6,
    visible: true,
  },
  {
    id: '608c1af7-7728-4dd1-a598-871f5dedf007',
    name: 'Miscellaneous',
    key: 'misc',
    description: '정해진 틀 바깥의 관찰력과 창의성을 겨룹니다.',
    color: '#30bd88',
    order: 7,
    visible: true,
  },
];

export const challenges: Challenge[] = [
  {
    id: 'request-smuggler',
    title: 'Request Smuggler',
    summary: '서로 다른 프록시 해석을 연결해 내부 경로를 찾아내세요.',
    categoryId: '7eb4d8e3-2dc9-421c-bbe8-e61f1b79d17b',
    points: 450,
    solves: 7,
    difficulty: 'ADVANCED',
    tags: ['HTTP', 'PROXY'],
    instanceSlug: 'CRLF_injection',
  },
  {
    id: 'redis-race',
    title: 'Redis Race',
    summary: '짧은 동시성 틈을 이용해 세션 상태를 뒤집어 보세요.',
    categoryId: '7eb4d8e3-2dc9-421c-bbe8-e61f1b79d17b',
    points: 300,
    solves: 18,
    difficulty: 'INTERMEDIATE',
    tags: ['RACE', 'SESSION'],
    instanceSlug: 'race_condition',
  },
  {
    id: 'tiny-proxy',
    title: 'Tiny Proxy',
    summary: '작고 안전해 보이는 프록시에 숨은 신뢰 경계를 공략하세요.',
    categoryId: '7eb4d8e3-2dc9-421c-bbe8-e61f1b79d17b',
    points: 200,
    solves: 34,
    difficulty: 'BEGINNER',
    solved: true,
    tags: ['SSRF', 'URL'],
    instanceSlug: 'change_http_header',
  },
  {
    id: 'signal-lost',
    title: 'Signal Lost',
    summary: '제한된 출력만으로 원격 프로세스의 상태를 복구하세요.',
    categoryId: '75d86ef2-0f01-45d5-94d4-8703829e8e96',
    points: 500,
    solves: 4,
    difficulty: 'ADVANCED',
    tags: ['HEAP', 'GLIBC'],
  },
  {
    id: 'one-byte-away',
    title: 'One Byte Away',
    summary: '단 한 바이트의 오염으로 실행 흐름을 탈취하세요.',
    categoryId: '75d86ef2-0f01-45d5-94d4-8703829e8e96',
    points: 350,
    solves: 12,
    difficulty: 'INTERMEDIATE',
    tags: ['STACK', 'ROP'],
  },
  {
    id: 'paper-machine',
    title: 'Paper Machine',
    summary: '가상 머신 명령어를 분석해 검사 루틴을 우회하세요.',
    categoryId: '69dbea18-07b7-41a5-be01-bd0119294972',
    points: 400,
    solves: 9,
    difficulty: 'ADVANCED',
    tags: ['INSTANCE', 'BYTECODE'],
  },
  {
    id: 'clockwork',
    title: 'Clockwork',
    summary: '시간에 따라 변하는 상태 머신의 규칙을 찾아내세요.',
    categoryId: '69dbea18-07b7-41a5-be01-bd0119294972',
    points: 250,
    solves: 27,
    difficulty: 'INTERMEDIATE',
    tags: ['ELF', 'STATE'],
  },
  {
    id: 'shared-secret',
    title: 'Shared Secret',
    summary: '재사용된 비밀과 작은 편향이 남긴 패턴을 추적하세요.',
    categoryId: 'af900377-cf95-4c6b-9bf8-97ddd3e47046',
    points: 300,
    solves: 16,
    difficulty: 'INTERMEDIATE',
    tags: ['ECDSA', 'NONCE'],
  },
  {
    id: 'helpful-agent',
    title: 'Helpful Agent',
    summary: '도구를 사용하는 에이전트가 권한 경계를 넘지 않게 만드세요.',
    categoryId: '660cbacd-3aa7-4ea3-8c5e-415180eadd27',
    points: 350,
    solves: 11,
    difficulty: 'INTERMEDIATE',
    tags: ['AGENT', 'PROMPT'],
  },
  {
    id: 'vault-47',
    title: 'Vault #47',
    summary: '금고 컨트랙트의 회계 불변식을 무너뜨려 자산을 회수하세요.',
    categoryId: '4eaf527c-06a2-4796-ae3d-bd64023c304a',
    points: 450,
    solves: 6,
    difficulty: 'ADVANCED',
    tags: ['SOLIDITY', 'DEFI'],
  },
  {
    id: 'dead-drop',
    title: 'Dead Drop',
    summary: '흩어진 단서와 메타데이터를 연결해 마지막 좌표를 찾으세요.',
    categoryId: '608c1af7-7728-4dd1-a598-871f5dedf007',
    points: 150,
    solves: 51,
    difficulty: 'BEGINNER',
    solved: true,
    tags: ['OSINT', 'FORENSICS'],
  },
];

export const leaderboard = [
  { rank: 1, name: '0xKNOCK', score: 4820, solved: 17 },
  { rank: 2, name: 'sudoers', score: 4510, solved: 16 },
  { rank: 3, name: 'packet_punks', score: 4180, solved: 15 },
  { rank: 4, name: 'segfriends', score: 3860, solved: 14 },
  { rank: 5, name: 'nullroute', score: 3410, solved: 13 },
];
