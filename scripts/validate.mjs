#!/usr/bin/env node
/**
 * 词库数据完整性与唯一性校验脚本
 * 用法：node scripts/validate.mjs
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const MANIFEST_PATH = path.join(ROOT_DIR, 'data', 'manifest.json');

const EXPECTED_BOOKS = ['b1', 'b2', 'b3', 'xb1', 'xb2', 'xb3', 'xb4'];

const REQUIRED_STRING_FIELDS = [
  'id',
  'book',
  'word',
  'phoneticUK',
  'phoneticUS',
  'syllables',
  'pos',
  'meaning',
  'example',
  'exampleCn',
  'mnemonic',
];

const REQUIRED_ARRAY_FIELDS = ['forms', 'collocations'];

const errors = [];
const warnings = [];
const seenIds = new Map();
let totalWords = 0;

function addError(ctx, msg) {
  errors.push(`[ERROR] ${ctx}: ${msg}`);
}

function addWarning(ctx, msg) {
  warnings.push(`[WARN] ${ctx}: ${msg}`);
}

function readJson(filePath, ctx) {
  if (!fs.existsSync(filePath)) {
    addError(ctx, `文件不存在: ${path.relative(ROOT_DIR, filePath)}`);
    return null;
  }
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (err) {
    addError(ctx, `JSON 解析失败: ${err.message}`);
    return null;
  }
}

function validateManifest() {
  const manifest = readJson(MANIFEST_PATH, 'manifest.json');
  if (!manifest) return null;

  if (!Array.isArray(manifest.books)) {
    addError('manifest.json', 'books 必须是数组');
    return null;
  }

  const bookIds = manifest.books.map((b) => b.id);
  for (const expected of EXPECTED_BOOKS) {
    if (!bookIds.includes(expected)) {
      addError('manifest.json', `缺少必需册次注册: ${expected}`);
    }
  }

  const seenBookIds = new Set();
  for (const book of manifest.books) {
    const ctx = `manifest.books[${book.id ?? 'unknown'}]`;
    if (!book.id || typeof book.id !== 'string') {
      addError(ctx, '缺少有效的 id');
      continue;
    }
    if (seenBookIds.has(book.id)) {
      addError(ctx, `重复注册册次 id: ${book.id}`);
    }
    seenBookIds.add(book.id);

    if (!book.title || typeof book.title !== 'string') {
      addError(ctx, '缺少有效的 title');
    }
    if (!book.dataFile || typeof book.dataFile !== 'string') {
      addError(ctx, '缺少有效的 dataFile');
    }
    if (!Array.isArray(book.units) || book.units.length !== 6) {
      addError(ctx, `外研社 2019 新版每册应包含 6 个 Unit，当前为 ${book.units?.length ?? 0}`);
    } else {
      const unitNums = new Set();
      for (const u of book.units) {
        if (typeof u.unit !== 'number' || u.unit < 1 || u.unit > 6) {
          addError(ctx, `无效的 unit 编号: ${u.unit}`);
        } else if (unitNums.has(u.unit)) {
          addError(ctx, `重复的 unit 编号: ${u.unit}`);
        } else {
          unitNums.add(u.unit);
        }
        if (!u.title || typeof u.title !== 'string') {
          addError(ctx, `Unit ${u.unit} 缺少英文标题 title`);
        }
      }
    }
  }

  return manifest;
}

function validateWordEntry(entry, bookId, index, fileName) {
  const ctx = `${fileName}#words[${index}] (${entry?.id ?? entry?.word ?? 'unknown'})`;

  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
    addError(ctx, '词条必须是对象');
    return;
  }

  // 1. 必填字符串字段检查
  for (const field of REQUIRED_STRING_FIELDS) {
    if (typeof entry[field] !== 'string' || entry[field].trim() === '') {
      addError(ctx, `必填字段 "${field}" 缺失或为空字符串`);
    }
  }

  // 2. unit 字段检查
  if (typeof entry.unit !== 'number' || !Number.isInteger(entry.unit) || entry.unit < 1 || entry.unit > 6) {
    addError(ctx, `必填字段 "unit" 必须是 1-6 的整数，当前值: ${JSON.stringify(entry.unit)}`);
  }

  // 3. book 一致性检查
  if (entry.book !== bookId) {
    addError(ctx, `字段 "book" (${entry.book}) 与所属分片 (${bookId}) 不一致`);
  }

  // 4. 数组字段检查 (forms, collocations)
  for (const field of REQUIRED_ARRAY_FIELDS) {
    if (!Array.isArray(entry[field])) {
      addError(ctx, `必填字段 "${field}" 必须是字符串数组`);
    } else if (entry[field].some((item) => typeof item !== 'string' || item.trim() === '')) {
      addError(ctx, `字段 "${field}" 包含非字符串或空项`);
    }
  }

  // 5. 布尔字段检查 (isKey)
  if (typeof entry.isKey !== 'boolean') {
    addError(ctx, `必填字段 "isKey" 必须是 boolean，当前值: ${JSON.stringify(entry.isKey)}`);
  }

  // 6. 全局 id 唯一性检查
  if (typeof entry.id === 'string' && entry.id.trim() !== '') {
    if (seenIds.has(entry.id)) {
      addError(ctx, `词条 id "${entry.id}" 重复，首次出现于 ${seenIds.get(entry.id)}`);
    } else {
      seenIds.set(entry.id, ctx);
    }
  }

  // 7. 音节拆分与原词字母一致性温和提醒
  if (typeof entry.word === 'string' && typeof entry.syllables === 'string') {
    const normalizedWord = entry.word.replace(/[\s-]/g, '').toLowerCase();
    const normalizedSyllables = entry.syllables.replace(/[·•.\-\s]/g, '').toLowerCase();
    if (normalizedWord !== normalizedSyllables) {
      addWarning(ctx, `syllables ("${entry.syllables}") 去除分隔符后与 word ("${entry.word}") 不完全一致`);
    }
  }
}

function main() {
  console.log('=== 山东外研社 2019 高中英语词库校验 ===\n');

  const manifest = validateManifest();
  if (manifest && Array.isArray(manifest.books)) {
    const perBookSummary = [];
    for (const book of manifest.books) {
      const filePath = path.join(ROOT_DIR, book.dataFile);
      const data = readJson(filePath, book.dataFile);
      if (!data) continue;

      if (data.book !== book.id) {
        addError(book.dataFile, `顶层 book ("${data.book}") 与 manifest 中 id ("${book.id}") 不一致`);
      }
      if (!Array.isArray(data.words)) {
        addError(book.dataFile, '顶层 words 必须是数组');
        continue;
      }

      data.words.forEach((word, idx) => validateWordEntry(word, book.id, idx, book.dataFile));
      totalWords += data.words.length;
      perBookSummary.push(`  - ${book.id.padEnd(4)} (${book.title}): ${data.words.length} 词`);
    }

    console.log('分片统计:');
    console.log(perBookSummary.join('\n'));
    console.log(`\n总计已校验词条: ${totalWords} 条 (唯一 id: ${seenIds.size} 个)\n`);
  }

  if (warnings.length > 0) {
    console.log('警告信息:');
    warnings.forEach((w) => console.warn(w));
    console.log('');
  }

  if (errors.length > 0) {
    console.error(`校验失败，共发现 ${errors.length} 个错误:`);
    errors.forEach((e) => console.error(e));
    process.exit(1);
  }

  if (totalWords === 0) {
    console.error('[ERROR] 词库中尚未包含任何演示词条。');
    process.exit(1);
  }

  console.log('✅ 全部校验通过！id 唯一性与必填字段完整性均符合规范。');
}

main();
