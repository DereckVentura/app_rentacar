export type KnowledgeEntry = {
  id: string;
  pregunta: string;
  respuesta: string;
  claves: string;
  publicada: boolean;
};

export const knowledgePrefix = 'chat_knowledge/';

export async function chatKnowledge(db: D1Database, draft = false): Promise<KnowledgeEntry[]> {
  const {results} = await db.prepare("SELECT key, data FROM settings WHERE key GLOB 'chat_knowledge/*' ORDER BY key").all<{key:string; data:string}>();
  return results.map(row=>({...JSON.parse(row.data),id:row.key.slice(knowledgePrefix.length)}))
    .filter(entry=>draft||entry.publicada);
}

export function chatWords(text: string): string[] {
  const common = /^(de|la|el|las|los|un|una|para|con|por|que|se|mi|me|como|cual|cuales|es|puedo|tiene|hay|quiero|saber)$/;
  return [...new Set((text.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().match(/[a-z0-9]+/g)||[])
    .filter(word=>word.length>1&&!common.test(word)))];
}

export function findChatAnswer(query: string, entries: KnowledgeEntry[]) {
  const words=chatWords(query);
  if(!words.length)return null;
  const scores=entries.map(entry=>{
    const question=chatWords(entry.pregunta), hints=chatWords(entry.claves);
    const exact=words.join(' ')===question.join(' ');
    const score=words.reduce((total,word)=>total+(hints.includes(word)?2:question.includes(word)?1:0),0);
    return {entry,score:exact?1000:score/words.length};
  }).filter(hit=>hit.score>=.6).sort((a,b)=>b.score-a.score);
  if(scores[0]?.score===scores[1]?.score&&scores[0]?.entry.respuesta!==scores[1]?.entry.respuesta)return null;
  return scores[0]?.entry??null;
}
