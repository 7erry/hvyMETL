/**
 * BSONLog generate and validate for the Changelog view.
 * The MongoDB URI is passed only as the child process env and is not logged.
 */

import { Router } from 'express';
import { generateBsonlogChangelog, redactMongoUri, validateBsonlogChangelog } from '../bsonlog/runBsonlog.js';
import { isHostedStudioRequest } from './hosted.js';
import { assertRequestMongoUri } from './pipelineCredentials.js';

export type BsonlogGenerateInput = {
  uri: string;
  database: string;
  collection: string;
};

export type BsonlogRouterDeps = {
  generate?: (input: BsonlogGenerateInput) => Promise<string>;
  validate?: (text: string) => Promise<{ ok: true } | { ok: false; error: string }>;
};

function readName(value: unknown): string {
  if (typeof value !== 'string') return '';
  const name = value.trim();
  if (!name || name.startsWith('-') || /[\0\r\n]/.test(name)) return '';
  return name;
}

export function createBsonlogRouter(deps: BsonlogRouterDeps = {}): Router {
  const generate = deps.generate ?? generateBsonlogChangelog;
  const validate = deps.validate ?? validateBsonlogChangelog;
  const router = Router();

  router.post('/generate', async (req, res) => {
    const uri = typeof req.body?.uri === 'string' ? req.body.uri.trim() : '';
    const database = readName(req.body?.database);
    const collection = readName(req.body?.collection);
    if (!uri || !database || !collection) {
      res.status(400).json({ error: 'MongoDB URI, database, and collection are required.' });
      return;
    }

    let checked = uri;
    if (isHostedStudioRequest(req)) {
      try {
        checked = assertRequestMongoUri(uri);
      } catch (error) {
        res.status(400).json({ error: error instanceof Error ? error.message : String(error) });
        return;
      }
    }

    try {
      const text = await generate({ uri: checked, database, collection });
      res.json({ text });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      res.status(500).json({ error: redactMongoUri(message) });
    }
  });

  router.post('/validate', async (req, res) => {
    const text = typeof req.body?.text === 'string' ? req.body.text : '';
    if (!text.trim()) {
      res.status(400).json({ error: 'Changelog text is required.' });
      return;
    }
    try {
      const result = await validate(text);
      if (!result.ok) {
        res.status(400).json({ error: result.error });
        return;
      }
      res.json({ ok: true });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      res.status(500).json({ error: redactMongoUri(message) });
    }
  });

  return router;
}
