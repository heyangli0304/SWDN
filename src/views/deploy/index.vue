<template>
  <div class="deploy-page">
    <div class="page-header"><h2>P/D 分离部署（算力-光网联动）</h2></div>

    <el-card>
      <el-alert
        title="流程说明"
        type="info"
        :closable="false"
        style="margin-bottom: 16px"
      >
        <div>1. 左侧算力侧先填：选择 P / D 节点、GPU 数量、P-D 传输带宽</div>
        <div>2. 右侧网络侧根据算力配置自动联动，只展示当前可分配的光端口</div>
        <div>3. 提交后将按 三个报文.md 的 ACTN 格式：建 OTN TE 隧道 → 下 ODUk 透传业务</div>
      </el-alert>

      <el-row :gutter="20">
        <!-- 左侧：算力侧（首填） -->
        <el-col :span="12">
          <div class="side-header compute-side">算力</div>
          <el-form
            ref="computeFormRef"
            :model="computeForm"
            :rules="computeRules"
            label-width="140px"
            class="side-form"
          >
            <el-divider content-position="left">P 集群 / 实例</el-divider>
            <el-form-item label="P 集群节点" prop="pCity">
              <el-select
                v-model="computeForm.pCity"
                placeholder="选择 P 节点"
                style="width: 100%"
                @change="onPCityChange"
              >
                <el-option
                  v-for="c in cityOptions"
                  :key="c.key"
                  :label="c.label"
                  :value="c.key"
                />
              </el-select>
            </el-form-item>
            <el-form-item label="P 实例 GPU 数量" prop="pGpuCount">
              <el-input-number v-model="computeForm.pGpuCount" :min="1" :max="64" />
              <span class="form-tip">仅用于前端展示</span>
            </el-form-item>

            <el-divider content-position="left">D 集群 / 实例</el-divider>
            <el-form-item label="D 集群节点" prop="dCity">
              <el-select
                v-model="computeForm.dCity"
                placeholder="选择 D 节点"
                style="width: 100%"
                :disabled="!computeForm.pCity"
                @change="onDCityChange"
              >
                <el-option
                  v-for="c in dCityOptions"
                  :key="c.key"
                  :label="c.label"
                  :value="c.key"
                />
              </el-select>
              <span class="form-tip">从剩余 2 个地点中选择</span>
            </el-form-item>
            <el-form-item label="D 实例 GPU 数量" prop="dGpuCount">
              <el-input-number v-model="computeForm.dGpuCount" :min="1" :max="64" />
              <span class="form-tip">仅用于前端展示</span>
            </el-form-item>

            <el-divider content-position="left">P-D 传输带宽</el-divider>
            <el-form-item label="带宽选择" prop="bandwidth">
              <el-select
                v-model="computeForm.bandwidth"
                placeholder="请选择传输带宽"
                style="width: 100%"
              >
                <el-option
                  v-for="option in bandwidthOptions"
                  :key="option"
                  :label="option"
                  :value="option"
                />
              </el-select>
            </el-form-item>
            <el-form-item label="任务名称" prop="taskName">
              <el-input v-model="computeForm.taskName" placeholder="如：LLaMA3-PD 部署" />
            </el-form-item>

            <el-form-item>
              <el-button
                type="primary"
                :loading="submitting"
                :disabled="!canSubmit"
                @click="handleSubmit"
              >提交部署</el-button>
              <el-button @click="resetForm">重置</el-button>
            </el-form-item>
          </el-form>
        </el-col>

        <!-- 右侧：网络侧（随算力联动） -->
        <el-col :span="12">
          <div class="side-header network-side">网络</div>

          <!-- 源网元 -->
          <div class="net-block" :class="{ disabled: !computeForm.pCity }">
            <div class="net-block-title">源 光网元</div>
            <template v-if="computeForm.pCity">
              <div class="ne-row">
                <span class="ne-label">网元名称</span>
                <el-tag type="primary">{{ sourceNode.city }} ({{ sourceNode.node_id }})</el-tag>
              </div>
              <div class="ne-row">
                <span class="ne-label">可用端口</span>
                <div class="port-list">
                  <el-tag
                    v-for="p in visibleSourcePorts"
                    :key="p.ltp_id"
                    type="success"
                    effect="plain"
                    class="port-tag"
                  >
                    {{ p.ltp_id }}
                    <span class="port-active">
                      （{{ computeForm.dCity ? "待占用" : "可用" }}）
                    </span>
                  </el-tag>
                  <span v-if="!visibleSourcePorts.length" class="port-empty">无可用端口</span>
                </div>
              </div>
            </template>
            <el-empty v-else description="请先在左侧选择 P 节点" :image-size="60" />
          </div>

          <!-- 宿网元 -->
          <div class="net-block" :class="{ disabled: !computeForm.dCity }">
            <div class="net-block-title">宿 光网元</div>
            <template v-if="computeForm.dCity">
              <div class="ne-row">
                <span class="ne-label">网元名称</span>
                <el-tag type="success">{{ destNode.city }} ({{ destNode.node_id }})</el-tag>
              </div>
              <div class="ne-row">
                <span class="ne-label">可用端口</span>
                <div class="port-list">
                  <el-tag
                    v-for="p in visibleDestPorts"
                    :key="p.ltp_id"
                    type="success"
                    effect="plain"
                    class="port-tag"
                  >
                    {{ p.ltp_id }}
                    <span class="port-active">（待占用）</span>
                  </el-tag>
                  <span v-if="!visibleDestPorts.length" class="port-empty">无可用端口</span>
                </div>
              </div>
            </template>
            <el-empty v-else description="选择 D 节点后显示宿网元" :image-size="60" />
          </div>

          <!-- 通道带宽 -->
          <div class="net-block" :class="{ disabled: !computeForm.bandwidth }">
            <div class="net-block-title">通道带宽（ODUk）</div>
            <template v-if="computeForm.bandwidth">
              <div class="oduk-display">
                <el-tag :type="hasAvailableOdu ? 'warning' : 'info'" size="large">
                  {{ hasAvailableOdu ? "ODU2（10G）" : "无可用ODUK" }}
                </el-tag>
              </div>
            </template>
            <el-empty v-else description="选择带宽后显示" :image-size="60" />
          </div>
        </el-col>
      </el-row>
    </el-card>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted } from "vue"
import { useRouter } from "vue-router"
import { ElMessage } from "element-plus"
import { getCityNodeMap, createTeTunnel, createODUkService } from "@/api/modules/network"
import { submitPDDeploy } from "@/api/modules/task"

const router = useRouter()
const computeFormRef = ref()
const submitting = ref(false)

const cityOptions = ref<{ key: string; label: string }[]>([])
const nodeMap = ref<Record<string, { city: string; node_id: string; ports: { ltp_id: string; label: string }[] }>>({})
const portPairMap = ref<Record<string, { src_ltp_id: string; dst_ltp_id: string }>>({})
const occupiedPortIds = ref<Set<string>>(new Set())

const FIXED_ODU_TYPE = "ietf-otn-types:prot-ODU2"
const FIXED_CLIENT_SIGNAL = "ietf-otn-types:client-signal-10GbE"
const bandwidthOptions = ["1Gbps", "10Gbps", "20Gbps", "50Gbps", "100Gbps"]
const FALLBACK_PORT_PAIR_MAP = {
  "guangzhou:shaoguan": { src_ltp_id: "50266127", dst_ltp_id: "167706640" },
  "shaoguan:guangzhou": { src_ltp_id: "167706640", dst_ltp_id: "50266127" },
  "guangzhou:shenzhen": { src_ltp_id: "50266126", dst_ltp_id: "285147138" },
  "shenzhen:guangzhou": { src_ltp_id: "285147138", dst_ltp_id: "50266126" },
  "shaoguan:shenzhen": { src_ltp_id: "167706639", dst_ltp_id: "285147137" },
  "shenzhen:shaoguan": { src_ltp_id: "285147137", dst_ltp_id: "167706639" },
}

async function fetchCityMap() {
  try {
    const res: any = await getCityNodeMap()
    const data = res?.data || res
    cityOptions.value = data.city_options || []
    nodeMap.value = data.nodes || {}
    portPairMap.value = Object.keys(data.port_pairs || {}).length
      ? data.port_pairs
      : FALLBACK_PORT_PAIR_MAP
  } catch (e: any) {
    // 降级：前端硬编码
    cityOptions.value = [
      { key: "guangzhou", label: "广州" },
      { key: "shaoguan", label: "韶关" },
      { key: "shenzhen", label: "深圳" },
    ]
    nodeMap.value = {
      guangzhou: {
        city: "广州",
        node_id: "0.19.95.36",
        ports: [
          { ltp_id: "50266127", label: "端口1" },
          { ltp_id: "50266126", label: "端口2" },
        ],
      },
      shaoguan: {
        city: "韶关",
        node_id: "0.19.32.18",
        ports: [
          { ltp_id: "167706640", label: "端口1" },
          { ltp_id: "167706639", label: "端口2" },
        ],
      },
      shenzhen: {
        city: "深圳",
        node_id: "0.20.68.207",
        ports: [
          { ltp_id: "285147138", label: "端口1" },
          { ltp_id: "285147137", label: "端口2" },
        ],
      },
    }
    portPairMap.value = FALLBACK_PORT_PAIR_MAP
  }
}

const computeForm = reactive({
  taskName: "",
  pCity: "",
  pGpuCount: 4,
  dCity: "",
  dGpuCount: 4,
  bandwidth: "",
})

const computeRules = {
  taskName: [{ required: true, message: "请输入任务名称", trigger: "blur" }],
  pCity: [{ required: true, message: "请选择 P 节点", trigger: "change" }],
  pGpuCount: [{ required: true, message: "请填写 GPU 数量", trigger: "change" }],
  dCity: [{ required: true, message: "请选择 D 节点", trigger: "change" }],
  dGpuCount: [{ required: true, message: "请填写 GPU 数量", trigger: "change" }],
  bandwidth: [{ required: true, message: "请选择传输带宽", trigger: "change" }],
}

// 网络侧联动状态（仅展示，无需选择）
const sourceNode = computed(() => nodeMap.value[computeForm.pCity] || { city: "", node_id: "", ports: [] })
const destNode = computed(() => nodeMap.value[computeForm.dCity] || { city: "", node_id: "", ports: [] })

const dCityOptions = computed(() =>
  cityOptions.value.filter((c) => c.key !== computeForm.pCity)
)

const activePortPair = computed(() => {
  if (!computeForm.pCity || !computeForm.dCity) return null
  return portPairMap.value[`${computeForm.pCity}:${computeForm.dCity}`] || null
})

function readDeployHistory() {
  try {
    const history = JSON.parse(localStorage.getItem("deploy_history") || "[]")
    return Array.isArray(history) ? history : []
  } catch {
    return []
  }
}

function refreshOccupiedPorts() {
  const next = new Set<string>()
  readDeployHistory().forEach((item: any) => {
    if (item?.srcLtp) next.add(String(item.srcLtp).trim())
    if (item?.dstLtp) next.add(String(item.dstLtp).trim())
  })
  occupiedPortIds.value = next
}

function isPortAvailable(ltpId: string) {
  return !occupiedPortIds.value.has(String(ltpId).trim())
}

// 未选 D：只展示源网元未占用端口；选中 D：两端只展示本次将占用的配对端口。
const visibleSourcePorts = computed(() => {
  const availablePorts = sourceNode.value.ports.filter((port) => isPortAvailable(port.ltp_id))
  if (!computeForm.dCity) return availablePorts
  if (!activePortPair.value) return []
  return availablePorts.filter((port) => port.ltp_id === activePortPair.value?.src_ltp_id)
})

const visibleDestPorts = computed(() => {
  if (!activePortPair.value) return []
  return destNode.value.ports.filter(
    (port) =>
      port.ltp_id === activePortPair.value?.dst_ltp_id
      && isPortAvailable(port.ltp_id)
  )
})

const hasAvailableOdu = computed(() => computeForm.bandwidth === "10Gbps")

const canSubmit = computed(() => {
  if (!computeForm.pCity || !computeForm.dCity) return false
  return hasAvailableOdu.value
    && visibleSourcePorts.value.length === 1
    && visibleDestPorts.value.length === 1
})

function onPCityChange() {
  computeForm.dCity = ""
}

function onDCityChange() {
  // 无需处理选择状态，直接联动
}

function resetForm() {
  computeForm.taskName = ""
  computeForm.pCity = ""
  computeForm.pGpuCount = 4
  computeForm.dCity = ""
  computeForm.dGpuCount = 4
  computeForm.bandwidth = ""
}

async function handleSubmit() {
  await computeFormRef.value?.validate()
  refreshOccupiedPorts()
  if (!canSubmit.value) {
    ElMessage.warning("当前端口或带宽没有可用的 ODUk 资源")
    return
  }
  submitting.value = true
  try {
    const srcNodeId = sourceNode.value.node_id
    const dstNodeId = destNode.value.node_id
    const srcLtp = visibleSourcePorts.value[0]?.ltp_id
    const dstLtp = visibleDestPorts.value[0]?.ltp_id

    const tunnelName = `tunnel-${computeForm.pCity}_${computeForm.dCity}-${Date.now().toString(36)}`
    const clientSvcName = `svc-${computeForm.pCity}_${computeForm.dCity}-${Date.now().toString(36)}`
    const clientSignal = FIXED_CLIENT_SIGNAL

    // 1. 按报文 7.2.1 格式构造 payload 创建 OTN TE 隧道
    const tunnelPayload = {
      "ietf-te:tunnel": [{
        "name": tunnelName,
        "title": `tunnel_${computeForm.pCity}_${computeForm.dCity}`,
        "encoding": "ietf-te-types:lsp-encoding-oduk",
        "switching-type": "ietf-te-types:switching-otn",
        "provisioning-state": "ietf-te-types:tunnel-admin-state-down",
        "source": srcNodeId,
        "destination": dstNodeId,
        "te-bandwidth": {
          "ietf-otn-tunnel:odu-type": FIXED_ODU_TYPE,
          "ietf-otn-tunnel:connection-bandwidth": clientSignal,
        },
        "protection": {"enable": false},
        "restoration": {"enable": false},
        "te-topology-identifier": {
          "provider-id": "5555",
          "client-id": "6666",
          "topology-id": "11",
        },
        "p2p-primary-paths": {
          "p2p-primary-path": [{
            "name": "primary-path",
            "path-scope": "ietf-te-types:path-scope-end-to-end",
            "explicit-route-objects": {
              "route-object-include-exclude": [{
                "index": 1,
                "explicit-route-usage": "ietf-te-types:route-include-ero",
                "unnumbered-hop": {
                  "node-id": srcNodeId,
                  "link-tp-id": 0,
                  "hop-type": "STRICT",
                },
              }],
            },
            "optimizations": {
              "optimization-metric": [{
                "metric-type": "ietf-te-types:path-metric-delay-average",
                "weight": {"1": 1},
              }],
            },
          }],
        },
      }],
    }

    const tunnelResp: any = await createTeTunnel(tunnelPayload)

    // 检查响应：报文格式的响应是 { "ietf-te:tunnel": [...] }
    const tunnelData = tunnelResp?.["ietf-te:tunnel"]?.[0] || tunnelResp?.data
    if (!tunnelData) {
      throw new Error(tunnelResp?.message || "隧道创建失败")
    }

    // 2. 按报文 7.2.3 格式构造 payload 下 ODUk 透传业务
    const svcPayload = {
      "ietf-trans-client-service:client-svc-instances": [{
        "client-svc-name": clientSvcName,
        "client-svc-title": `client_svc_${computeForm.pCity}_${computeForm.dCity}`,
        "access-provider-id": "5555",
        "access-client-id": "6666",
        "access-topology-id": "11",
        "src-access-ports": {
          "access-node-id": srcNodeId,
          "access-ltp-id": Number(srcLtp) || srcLtp,
          "client-signal": clientSignal,
        },
        "dst-access-ports": {
          "access-node-id": dstNodeId,
          "access-ltp-id": Number(dstLtp) || dstLtp,
          "client-signal": clientSignal,
        },
        "admin-status": "ietf-te-types:tunnel-admin-state-up",
        "svc-tunnels": [{
          "tunnel-name": tunnelName,
        }],
      }],
    }

    const svcResp: any = await createODUkService(svcPayload)

    const svcData = svcResp?.["ietf-trans-client-service:client-svc-instances"]?.[0] || svcResp?.data
    if (!svcData) {
      throw new Error(svcResp?.message || "业务下发失败")
    }

    // 3. 同时调用 orchestrator 流程（用于算力作业侧），保证任务列表可见
    try {
      await submitPDDeploy({
        source_node: srcNodeId,
        dest_node: dstNodeId,
        model_name: "LLaMA3-70B",
        task_name: computeForm.taskName,
        odu_type: FIXED_ODU_TYPE,
        bandwidth: "10000",
        p_cluster: `${sourceNode.value.city}-DC-A`,
        d_cluster: `${destNode.value.city}-DC-B`,
        tunnel_name: tunnelName,
        p_gpu_count: computeForm.pGpuCount,
        d_gpu_count: computeForm.dGpuCount,
      })
    } catch (e) {
      console.warn("算力作业提交跳过:", e)
    }

    // 4. 保存部署信息
    const deployInfo = {
      taskName: computeForm.taskName,
      pCity: computeForm.pCity,
      dCity: computeForm.dCity,
      pCityLabel: sourceNode.value.city,
      dCityLabel: destNode.value.city,
      pNodeId: srcNodeId,
      dNodeId: dstNodeId,
      srcLtp,
      dstLtp,
      pGpuCount: computeForm.pGpuCount,
      dGpuCount: computeForm.dGpuCount,
      oduType: FIXED_ODU_TYPE,
      bandwidth: computeForm.bandwidth,
      tunnelName,
      clientSvcName,
      timestamp: Date.now(),
    }
    const history = JSON.parse(localStorage.getItem("deploy_history") || "[]")
    history.push(deployInfo)
    localStorage.setItem("deploy_history", JSON.stringify(history))

    ElMessage.success(`部署成功：隧道 ${tunnelName} + 业务 ${clientSvcName}`)
    router.push("/task")
  } catch (e: any) {
    ElMessage.error(e?.message || "部署失败")
  } finally {
    submitting.value = false
  }
}

onMounted(async () => {
  refreshOccupiedPorts()
  await fetchCityMap()
})
</script>

<style scoped lang="scss">
.deploy-page {
  .page-header {
    margin-bottom: 16px;
    h2 { margin: 0; }
  }
  .side-header {
    font-weight: 600;
    font-size: 16px;
    margin-bottom: 12px;
    padding: 8px 12px;
    border-radius: 4px;
  }
  .compute-side {
    background: #ecf5ff;
    color: #409eff;
  }
  .network-side {
    background: #fdf6ec;
    color: #e6a23c;
  }
  .side-form {
    padding: 0 12px;
  }
  .form-tip {
    margin-left: 12px;
    font-size: 12px;
    color: #909399;
  }
  .net-block {
    border: 1px solid #ebeef5;
    border-radius: 6px;
    padding: 12px 16px;
    margin-bottom: 14px;
    background: #fafbfc;
    transition: all 0.3s;
    &.disabled {
      opacity: 0.55;
      .net-block-title { color: #909399; }
    }
    .net-block-title {
      font-weight: 600;
      font-size: 14px;
      color: #303133;
      margin-bottom: 10px;
      padding-left: 8px;
      border-left: 3px solid #409eff;
    }
    .ne-row {
      display: flex;
      align-items: center;
      gap: 12px;
      margin: 8px 0;
      .ne-label {
        color: #606266;
        min-width: 70px;
        font-size: 13px;
      }
    }
    .port-list {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      .port-active {
        color: #67c23a;
        font-size: 12px;
      }
      .port-empty {
        display: inline-flex;
        align-items: center;
        min-height: 24px;
        color: #909399;
        font-size: 13px;
      }
    }
    .net-tip {
      margin-top: 8px;
      color: #909399;
      font-size: 12px;
    }
    .oduk-display {
      display: flex;
      align-items: center;
      gap: 12px;
    }
  }
}
</style>
