<template>
  <div class="inference-page">
    <div class="page-header">
      <div>
        <h2>多模态推理</h2>
        <p>支持文字与图片组合输入，消息将发送到所选 P/D 推理服务。</p>
      </div>
    </div>

    <el-row :gutter="16">
      <el-col :xs="24" :lg="7">
        <el-card header="推理配置" class="config-card">
          <el-alert title="模型说明" type="info" :closable="false" class="model-alert">
            <div>当前使用模型：<strong>LLaMA3-70B</strong></div>
            <div>模型 ID：1001；GPU：A100-80G</div>
          </el-alert>
          <el-form label-position="top">
            <el-form-item label="选择服务">
              <el-select
                v-model="selectedJob"
                placeholder="选择已部署的推理服务"
                style="width: 100%"
                :loading="jobsLoading"
              >
                <el-option
                  v-for="job in jobList"
                  :key="job.id"
                  :label="job.name"
                  :value="job.id"
                />
              </el-select>
              <span v-if="!jobsLoading && !jobList.length" class="form-tip">
                暂无服务，可先编辑消息，部署任务后即可发送。
              </span>
            </el-form-item>
            <el-form-item label="部署模式">
              <el-tag type="success">P/D 分离部署</el-tag>
            </el-form-item>
            <el-form-item label="输出模式">
              <el-radio-group v-model="streamMode">
                <el-radio value="true">流式输出</el-radio>
                <el-radio value="false">完整输出</el-radio>
              </el-radio-group>
            </el-form-item>
          </el-form>
        </el-card>
      </el-col>

      <el-col :xs="24" :lg="17">
        <el-card class="chat-card">
          <template #header>
            <div class="chat-title">
              <span>多模态对话</span>
              <el-tag v-if="selectedService" size="small" type="success">
                {{ selectedService.shortName }}
              </el-tag>
              <el-tag v-else size="small" type="info">未选择服务</el-tag>
            </div>
          </template>

          <div ref="chatRef" class="chat-container" v-loading="sending">
            <div v-if="!messages.length" class="chat-welcome">
              <div class="welcome-icon">AI</div>
              <strong>开始一次多模态推理</strong>
              <span>输入问题，或添加图片后一起发送。</span>
            </div>

            <div
              v-for="(message, index) in messages"
              :key="index"
              :class="['chat-msg', message.role === 'user' ? 'msg-user' : 'msg-assistant']"
            >
              <div class="avatar">{{ message.role === "user" ? "你" : "AI" }}</div>
              <div class="msg-content">
                <p v-if="message.text">{{ message.text }}</p>
                <div v-if="message.images?.length" class="msg-images">
                  <img
                    v-for="image in message.images"
                    :key="image.url"
                    :src="image.url"
                    :alt="image.name"
                    class="msg-img"
                  />
                </div>
              </div>
            </div>
          </div>

          <div class="composer">
            <div v-if="uploadedImages.length" class="image-preview">
              <div v-for="(image, index) in uploadedImages" :key="image.url" class="preview-item">
                <img :src="image.url" :alt="image.name" />
                <div class="preview-info">
                  <span>{{ image.name }}</span>
                  <small>{{ formatFileSize(image.size) }}</small>
                </div>
                <el-button
                  circle
                  size="small"
                  :icon="Delete"
                  aria-label="移除图片"
                  @click="removeImage(index)"
                />
              </div>
            </div>

            <el-input
              v-model="inputText"
              type="textarea"
              :rows="3"
              resize="none"
              maxlength="2000"
              show-word-limit
              placeholder="输入文字；Enter 发送，Shift + Enter 换行"
              @keydown.enter.exact.prevent="sendMessage"
            />

            <div class="composer-actions">
              <div>
                <el-button :icon="Picture" @click="triggerImageUpload">添加图片</el-button>
                <input
                  ref="imageInputRef"
                  class="file-input"
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  multiple
                  @change="handleImageUpload"
                />
                <span class="upload-tip">PNG/JPG/WebP/GIF，最多 4 张，每张不超过 5MB</span>
              </div>
              <el-button
                type="primary"
                :icon="Promotion"
                :loading="sending"
                :disabled="!canSend"
                @click="sendMessage"
              >发送</el-button>
            </div>
          </div>
        </el-card>
      </el-col>
    </el-row>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from "vue"
import { Delete, Picture, Promotion } from "@element-plus/icons-vue"
import { ElMessage } from "element-plus"
import { getTaskList } from "@/api/modules/task"
import { getCityNodeMap } from "@/api/modules/network"
import { submitChatCompletion } from "@/api/modules/inference"

interface UploadedImage {
  name: string
  size: number
  url: string
}

interface ChatMessage {
  role: "user" | "assistant"
  text?: string
  images?: UploadedImage[]
}

const selectedJob = ref("")
const streamMode = ref("false")
const inputText = ref("")
const chatRef = ref<HTMLDivElement>()
const imageInputRef = ref<HTMLInputElement>()
const sending = ref(false)
const jobsLoading = ref(false)
const uploadedImages = ref<UploadedImage[]>([])
const messages = ref<ChatMessage[]>([])
const jobList = ref<any[]>([])
const nodeMap = ref<Record<string, { city: string; node_id: string }>>({})

const selectedService = computed(() =>
  jobList.value.find((job) => job.id === selectedJob.value) || null
)

const canSend = computed(() =>
  Boolean(
    selectedJob.value
    && !sending.value
    && (inputText.value.trim() || uploadedImages.value.length)
  )
)

function readDeployHistory() {
  try {
    const history = JSON.parse(localStorage.getItem("deploy_history") || "[]")
    return Array.isArray(history) ? history : []
  } catch {
    return []
  }
}

async function fetchNodeMap() {
  try {
    const response: any = await getCityNodeMap()
    const data = response?.data || response
    nodeMap.value = data.nodes || {}
  } catch {
    nodeMap.value = {
      shaoguan: { city: "韶关", node_id: "0.19.32.18" },
      guangzhou: { city: "广州", node_id: "0.19.95.36" },
      shenzhen: { city: "深圳", node_id: "0.20.68.207" },
    }
  }
}

function cityOfNode(nodeId: string) {
  return Object.values(nodeMap.value).find((node) => node.node_id === nodeId)?.city || nodeId
}

async function fetchJobList() {
  jobsLoading.value = true
  try {
    const response: any = await getTaskList()
    const tunnels = Array.isArray(response?.data) ? response.data : []
    const history = readDeployHistory()
    const seen = new Set<string>()

    jobList.value = tunnels.flatMap((tunnel: any, index: number) => {
      const id = tunnel["tunnel-name"] || tunnel.name || `job-${index}`
      if (seen.has(id)) return []
      seen.add(id)
      const matched = [...history].reverse().find((item: any) => item.tunnelName === id)
      const source = cityOfNode(tunnel.source || "")
      const destination = cityOfNode(tunnel.destination || "")
      const taskName = matched?.taskName || `P/D 推理服务 ${index + 1}`
      return [{
        id,
        shortName: taskName,
        name: `${taskName}（${source} → ${destination}）`,
      }]
    })

    if (!selectedJob.value && jobList.value.length) {
      selectedJob.value = jobList.value[0].id
    }
  } catch (error) {
    console.error(error)
    jobList.value = []
    ElMessage.error("获取推理服务失败")
  } finally {
    jobsLoading.value = false
  }
}

function triggerImageUpload() {
  imageInputRef.value?.click()
}

function handleImageUpload(event: Event) {
  const target = event.target as HTMLInputElement
  const files = Array.from(target.files || [])
  const remainingSlots = 4 - uploadedImages.value.length

  if (remainingSlots <= 0) {
    ElMessage.warning("最多添加 4 张图片")
    target.value = ""
    return
  }

  files.slice(0, remainingSlots).forEach((file) => {
    if (!file.type.startsWith("image/")) {
      ElMessage.warning(`${file.name} 不是图片文件`)
      return
    }
    if (file.size > 5 * 1024 * 1024) {
      ElMessage.warning(`${file.name} 超过 5MB`)
      return
    }

    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === "string") {
        uploadedImages.value.push({
          name: file.name,
          size: file.size,
          url: reader.result,
        })
      }
    }
    reader.readAsDataURL(file)
  })

  if (files.length > remainingSlots) {
    ElMessage.warning("最多添加 4 张图片，超出的文件未加入")
  }
  target.value = ""
}

function removeImage(index: number) {
  uploadedImages.value.splice(index, 1)
}

function formatFileSize(size: number) {
  return size < 1024 * 1024
    ? `${Math.max(1, Math.round(size / 1024))} KB`
    : `${(size / 1024 / 1024).toFixed(1)} MB`
}

async function scrollToLatest() {
  await nextTick()
  if (chatRef.value) {
    chatRef.value.scrollTop = chatRef.value.scrollHeight
  }
}

async function sendMessage() {
  const text = inputText.value.trim()
  if (!text && !uploadedImages.value.length) return
  if (!selectedJob.value) {
    ElMessage.warning("请先选择一个已部署的推理服务")
    return
  }

  const images = uploadedImages.value.map((image) => ({ ...image }))
  messages.value.push({
    role: "user",
    text: text || undefined,
    images: images.length ? images : undefined,
  })
  inputText.value = ""
  uploadedImages.value = []
  sending.value = true
  await scrollToLatest()

  const content: any[] = []
  if (text) content.push({ type: "text", text })
  images.forEach((image) => {
    content.push({
      type: "image_url",
      image_url: { url: image.url },
    })
  })

  try {
    const response: any = await submitChatCompletion(selectedJob.value, {
      model: "LLaMA3-70B",
      messages: [{
        role: "user",
        content: images.length ? content : text,
      }],
      stream: streamMode.value,
    })
    const responseBody = response?.respBody || response
    const assistantText =
      responseBody?.choices?.[0]?.message?.content
      || responseBody?.choices?.[0]?.text
      || "推理服务已接收请求，但未返回文本内容。"
    messages.value.push({ role: "assistant", text: assistantText })
  } catch (error: any) {
    console.error(error)
    messages.value.push({
      role: "assistant",
      text: `请求失败：${error?.respError || error?.message || "推理服务暂不可用"}`,
    })
    ElMessage.error("多模态推理请求失败")
  } finally {
    sending.value = false
    await scrollToLatest()
  }
}

onMounted(async () => {
  await fetchNodeMap()
  await fetchJobList()
})
</script>

<style scoped lang="scss">
.inference-page {
  padding: 20px;

  .page-header {
    margin-bottom: 16px;

    h2 {
      margin: 0 0 6px;
    }

    p {
      margin: 0;
      color: #909399;
      font-size: 13px;
    }
  }

  .config-card,
  .chat-card {
    min-height: 610px;
  }

  .model-alert {
    margin-bottom: 16px;
  }

  .form-tip {
    display: block;
    margin-top: 6px;
    color: #909399;
    font-size: 12px;
    line-height: 1.5;
  }

  .chat-title {
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-weight: 600;
  }

  .chat-container {
    height: 390px;
    padding: 16px;
    overflow-y: auto;
    border: 1px solid #ebeef5;
    border-radius: 10px;
    background: #f7f9fc;
  }

  .chat-welcome {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    height: 100%;
    color: #909399;

    .welcome-icon {
      display: grid;
      place-items: center;
      width: 54px;
      height: 54px;
      margin-bottom: 12px;
      border-radius: 16px;
      color: #fff;
      font-weight: 700;
      background: linear-gradient(135deg, #409eff, #7a7cff);
    }

    strong {
      margin-bottom: 6px;
      color: #303133;
    }
  }

  .chat-msg {
    display: flex;
    align-items: flex-start;
    gap: 9px;
    margin-bottom: 18px;

    .avatar {
      display: grid;
      place-items: center;
      flex: 0 0 34px;
      width: 34px;
      height: 34px;
      border-radius: 50%;
      color: #fff;
      font-size: 12px;
      background: #7a7cff;
    }

    .msg-content {
      max-width: 72%;
      padding: 11px 13px;
      border: 1px solid #e4e7ed;
      border-radius: 5px 12px 12px;
      line-height: 1.55;
      word-break: break-word;
      background: #fff;

      p {
        margin: 0;
        white-space: pre-wrap;
      }
    }

    &.msg-user {
      flex-direction: row-reverse;

      .avatar {
        background: #409eff;
      }

      .msg-content {
        border: 0;
        border-radius: 12px 5px 12px 12px;
        color: #fff;
        background: #409eff;
      }
    }
  }

  .msg-images {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 8px;

    .msg-img {
      width: 150px;
      height: 110px;
      border-radius: 7px;
      object-fit: cover;
      background: #fff;
    }
  }

  .composer {
    margin-top: 12px;
    padding: 12px;
    border: 1px solid #dcdfe6;
    border-radius: 10px;
    background: #fff;

    &:focus-within {
      border-color: #409eff;
      box-shadow: 0 0 0 2px rgba(64, 158, 255, 0.1);
    }

    :deep(.el-textarea__inner) {
      padding: 0 0 6px;
      border: 0;
      box-shadow: none;
    }
  }

  .image-preview {
    display: flex;
    gap: 10px;
    margin-bottom: 10px;
    overflow-x: auto;

    .preview-item {
      display: grid;
      grid-template-columns: 48px minmax(80px, 1fr) 28px;
      align-items: center;
      gap: 8px;
      min-width: 210px;
      padding: 7px;
      border: 1px solid #ebeef5;
      border-radius: 8px;
      background: #f7f9fc;

      img {
        width: 48px;
        height: 48px;
        border-radius: 6px;
        object-fit: cover;
      }
    }

    .preview-info {
      min-width: 0;

      span,
      small {
        display: block;
      }

      span {
        overflow: hidden;
        font-size: 12px;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      small {
        margin-top: 3px;
        color: #909399;
      }
    }
  }

  .composer-actions {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-top: 8px;

    > div {
      display: flex;
      align-items: center;
      gap: 8px;
    }
  }

  .file-input {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
  }

  .upload-tip {
    color: #909399;
    font-size: 12px;
  }
}

@media (max-width: 1200px) {
  .inference-page {
    .config-card {
      min-height: auto;
      margin-bottom: 16px;
    }

    .composer-actions {
      align-items: flex-end;

      > div {
        align-items: flex-start;
        flex-direction: column;
      }
    }
  }
}
</style>
