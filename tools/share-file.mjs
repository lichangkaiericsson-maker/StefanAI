#!/usr/bin/env node

import { promises as fs } from 'node:fs'
import path from 'node:path'
import process from 'node:process'

const API_URL = 'https://claudeops.wbdao.cn/api/chat/upload-image'

class CliError extends Error {
  constructor(message, exitCode = 1) {
    super(message)
    this.name = 'CliError'
    this.exitCode = exitCode
  }
}

function isRecord(value) {
  return typeof value === 'object' && value !== null
}

function readString(payload, key) {
  if (!isRecord(payload)) {
    return null
  }
  const value = payload[key]
  return typeof value === 'string' && value.trim().length > 0 ? value : null
}

function pickResponseData(payload) {
  if (isRecord(payload) && 'data' in payload && isRecord(payload.data)) {
    return payload.data
  }
  return isRecord(payload) ? payload : {}
}

function extractUrl(payload) {
  const data = pickResponseData(payload)
  return readString(data, 'url') ?? readString(data, 'image_url') ?? null
}

function extractMessage(payload, fallbackRaw = '') {
  if (!isRecord(payload)) {
    const text = fallbackRaw.trim()
    return text.length > 0 ? text : null
  }

  return (
    readString(payload, 'message')
    ?? (isRecord(payload.error) ? readString(payload.error, 'message') : null)
    ?? (isRecord(payload.data) ? readString(payload.data, 'message') : null)
    ?? (() => {
      const text = fallbackRaw.trim()
      return text.length > 0 ? text : null
    })()
  )
}

function log(message) {
  console.error(`[share-file] ${message}`)
}

async function main() {
  const inputPath = process.argv[2]
  if (!inputPath) {
    throw new CliError('用法: node tools/share-file.mjs <file-path>')
  }

  const token = process.env.SPECTRAI_API_TOKEN?.trim()
  if (!token) {
    throw new CliError('请设置环境变量 SPECTRAI_API_TOKEN')
  }

  const resolvedPath = path.resolve(process.cwd(), inputPath)

  let fileStat
  try {
    fileStat = await fs.stat(resolvedPath)
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') {
      throw new CliError(`文件不存在: ${inputPath}`)
    }
    throw new CliError(`读取文件失败: ${error instanceof Error ? error.message : String(error)}`)
  }

  if (!fileStat.isFile()) {
    throw new CliError(`文件不存在: ${inputPath}`)
  }

  const fileBuffer = await fs.readFile(resolvedPath)
  const fileName = path.basename(resolvedPath)

  log(`开始上传: ${fileName} (${fileBuffer.byteLength} bytes)`)

  const form = new FormData()
  form.append('file', new Blob([fileBuffer], { type: 'application/octet-stream' }), fileName)
  form.append('original_name', fileName)
  form.append('width', '0')
  form.append('height', '0')
  form.append('size', String(fileBuffer.byteLength))

  let response
  try {
    response = await fetch(API_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
      },
      body: form,
    })
  } catch (error) {
    throw new CliError(`网络请求失败: ${error instanceof Error ? error.message : String(error)}`)
  }

  const raw = await response.text()
  let parsed = {}

  if (raw.trim().length > 0) {
    try {
      parsed = JSON.parse(raw)
    } catch {
      parsed = {}
    }
  }

  if (!response.ok) {
    const message = extractMessage(parsed, raw) ?? `上传失败 (${response.status})`
    throw new CliError(message)
  }

  if (isRecord(parsed) && 'success' in parsed && parsed.success === false) {
    const message = extractMessage(parsed, raw) ?? '上传失败'
    throw new CliError(message)
  }

  const url = extractUrl(parsed)
  if (!url) {
    throw new CliError('上传成功但响应中缺少 url 字段')
  }

  log('上传成功')
  process.stdout.write(`${url}\n`)
}

main().catch((error) => {
  if (error instanceof CliError) {
    console.error(error.message)
    process.exit(error.exitCode)
  }

  console.error(error instanceof Error ? error.message : String(error))
  process.exit(1)
})
