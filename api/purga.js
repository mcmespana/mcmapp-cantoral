// Borra de la red de Vercel el índice del catálogo, para que las apps vean lo que
// se acaba de publicar. Lo llama `scripts/admin/catalogo.py`: desde Python no se
// puede (el entorno de Python de Vercel no da acceso a esto y el de Node sí).
import { createHmac, timingSafeEqual } from 'node:crypto';
import { dangerouslyDeleteByTag } from '@vercel/functions';

// La misma cuenta que `clave_de_purga` en catalogo.py: así no hay otra clave que guardar.
const base = (process.env.DATABASE_URL || '').trim();
const buena = createHmac('sha256', base).update('purga del catalogo').digest();

export async function POST(request) {
  const dada = Buffer.from(request.headers.get('x-purga') || '', 'hex');
  if (!base || dada.length !== buena.length || !timingSafeEqual(dada, buena)) {
    return Response.json({ error: 'No' }, { status: 403 });
  }
  await dangerouslyDeleteByTag('catalogo');
  return Response.json({ ok: true });
}
