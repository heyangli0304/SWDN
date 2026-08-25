<template>
  <div class="task-page">
    <div class="page-header">
      <div>
        <h2>任务列表</h2>
        <p>每次部署对应一条任务记录，单击任务即可查看其专属 P/D 链路。</p>
      </div>
      <el-button type="primary" icon="Plus" @click="router.push('/deploy')">新建部署</el-button>
    </div>

    <el-alert title="模型说明" type="info" :closable="false" class="model-alert">
      <div>当前使用模型：<strong>LLaMA3-70B</strong>（模型 ID：1001）</div>
      <div>GPU 类型：A100-80G；网络承载固定为 ODU2 / 10GbE</div>
    </el-alert>

    <el-card class="task-table-card">
      <el-table
        ref="taskTableRef"
        :data="taskList"
        row-key="taskId"
        stripe
        highlight-current-row
        style="width: 100%"
        v-loading="loading"
        @row-click="selectTask"
      >
        <el-table-column type="index" label="序号" width="60" />
        <el-table-column prop="taskName" label="任务名称" min-width="180">
          <template #default="{ row }">
            <div class="task-name-cell">
              <span>{{ row.taskName }}</span>
              <el-tag v-if="row.taskId === selectedTaskId" size="small" effect="dark">当前链路</el-tag>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="任务性质" width="130">
          <template #default>
            <el-tag size="small">P/D 分离部署</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="P 实例所在 DC" min-width="170">
          <template #default="{ row }">
            <el-tag type="primary" size="small">{{ row.pInstance.node || "-" }}</el-tag>
            <div class="cell-sub">{{ row.pInstance.cluster }}</div>
          </template>
        </el-table-column>
        <el-table-column label="D 实例所在 DC" min-width="170">
          <template #default="{ row }">
            <el-tag type="success" size="small">{{ row.dInstance.node || "-" }}</el-tag>
            <div class="cell-sub">{{ row.dInstance.cluster }}</div>
          </template>
        </el-table-column>
        <el-table-column prop="status" label="状态" width="110">
          <template #default="{ row }">
            <el-tag :type="statusMap[row.status] || 'info'" size="small">{{ row.status }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="详情" width="110">
          <template #default="{ row }">
            <el-button
              link
              type="primary"
              :disabled="!row.tunnelName"
              @click.stop="queryOpticalNetwork(row)"
            >查询光网络</el-button>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="90">
          <template #default="{ row }">
            <el-button link type="danger" @click.stop="handleCancel(row)">删除</el-button>
          </template>
        </el-table-column>
      </el-table>
      <el-empty v-if="!loading && !taskList.length" description="暂无部署任务" />
    </el-card>

    <el-card v-if="selectedTask" class="link-card" v-loading="linkLoading">
      <template #header>
        <div class="link-header">
          <div>
            <strong>分布式跨域推理网络图</strong>
            <span>{{ selectedTask.taskName }}</span>
          </div>
          <div class="link-tags">
            <el-tag :type="statusMap[selectedTask.status] || 'info'">{{ selectedTask.status }}</el-tag>
          </div>
        </div>
      </template>

      <div class="task-summary">
        <div><span>P 实例 GPU</span><strong>{{ selectedTask.pGpuCount }} 张</strong></div>
        <div><span>D 实例 GPU</span><strong>{{ selectedTask.dGpuCount }} 张</strong></div>
        <div class="port-summary">
          <span>源端口</span>
          <div v-if="portLocationFields(selectedTask.srcLtp)" class="port-location">
            <div v-for="field in portLocationFields(selectedTask.srcLtp)" :key="field.label">
              <small>{{ field.label }}</small>
              <b>{{ field.value }}</b>
            </div>
          </div>
          <strong v-else>端口位置暂缺</strong>
        </div>
        <div class="port-summary">
          <span>宿端口</span>
          <div v-if="portLocationFields(selectedTask.dstLtp)" class="port-location">
            <div v-for="field in portLocationFields(selectedTask.dstLtp)" :key="field.label">
              <small>{{ field.label }}</small>
              <b>{{ field.value }}</b>
            </div>
          </div>
          <strong v-else>端口位置暂缺</strong>
        </div>
        <div><span>链路时延</span><strong>{{ selectedTask.pathDelay }} μs</strong></div>
      </div>

      <div class="link-canvas">
        <div class="dc-endpoint source">
          <div class="dc-icon"><span></span></div>
          <strong>{{ selectedTask.pInstance.node }} DC</strong>
          <small>Prefill · GPU × {{ selectedTask.pGpuCount }}</small>
        </div>

        <div class="route-stack">
          <div
            v-for="lsp in recordRouteLsps"
            :key="lsp.role"
            :class="['route-row', lsp.role]"
          >
            <span class="route-label">{{ lsp.label }}</span>
            <div v-if="lsp.role === 'primary'" class="route-line">
              <div
                v-for="record in displayRouteRecords(lsp)"
                :key="`${lsp.role}-${record.order}-${record.position}-${record.nodeId}`"
                :class="['route-node', record.position]"
              >
                <span class="route-index">{{ record.nodeName }}</span>
                <div class="route-fields">
                  <small><b>节点名称</b>{{ record.nodeName }}</small>
                  <small><b>node-id</b>{{ record.nodeId }}</small>
                  <small><b>link-tp-id</b>{{ record.linkTpId }}</small>
                </div>
              </div>
            </div>
            <div v-else class="route-line backup-line"></div>
          </div>
        </div>

        <div class="dc-endpoint destination">
          <div class="dc-icon"><span></span></div>
          <strong>{{ selectedTask.dInstance.node }} DC</strong>
          <small>Decode · GPU × {{ selectedTask.dGpuCount }}</small>
        </div>
      </div>

      <div class="link-footnote">
        <span>隧道：{{ routeDisplayTitle(selectedTask) }}隧道</span>
      </div>
    </el-card>

    <el-empty v-else-if="!loading" description="选择任务后显示专属链路图" class="link-empty" />

    <el-dialog
      v-model="opticalDialogVisible"
      title="光网络资源详情"
      width="880px"
      :close-on-click-modal="false"
    >
      <div v-if="currentOptical" v-loading="opticalLoading">
        <el-descriptions title="OTN TE 隧道" :column="2" border class="detail-section">
          <el-descriptions-item label="隧道名称">{{ currentOptical.tunnelName }}</el-descriptions-item>
          <el-descriptions-item label="状态">
            <el-tag :type="tunnelStateTag" size="small">{{ currentOptical.tunnelState }}</el-tag>
          </el-descriptions-item>
          <el-descriptions-item label="源节点">
            {{ currentOptical.source }}（{{ currentOptical.sourceCity }}）
          </el-descriptions-item>
          <el-descriptions-item label="宿节点">
            {{ currentOptical.destination }}（{{ currentOptical.destCity }}）
          </el-descriptions-item>
          <el-descriptions-item label="编码类型">oduk</el-descriptions-item>
          <el-descriptions-item label="交换类型">otn</el-descriptions-item>
          <el-descriptions-item label="ODU 类型">ODU2</el-descriptions-item>
          <el-descriptions-item label="Client Signal">10GbE</el-descriptions-item>
        </el-descriptions>

        <el-descriptions title="ODUk 透传业务" :column="2" border class="detail-section">
          <el-descriptions-item label="业务名称">{{ currentOptical.clientSvcName || "-" }}</el-descriptions-item>
          <el-descriptions-item label="业务状态">
            <el-tag :type="svcStateTag" size="small">{{ currentOptical.svcState }}</el-tag>
          </el-descriptions-item>
          <el-descriptions-item label="源接入节点">{{ currentOptical.srcNodeId || "-" }}</el-descriptions-item>
          <el-descriptions-item label="宿接入节点">{{ currentOptical.dstNodeId || "-" }}</el-descriptions-item>
          <el-descriptions-item label="时延">{{ currentOptical.latency || "-" }} μs</el-descriptions-item>
        </el-descriptions>
      </div>
      <el-empty v-else description="暂无数据" />

      <template #footer>
        <el-button @click="opticalDialogVisible = false">关闭</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from "vue"
import { useRouter } from "vue-router"
import { ElMessage, ElMessageBox } from "element-plus"
import { cancelTask, getTaskList } from "@/api/modules/task"
import {
  getCityNodeMap,
  getODUkService,
  getTeTunnelDetail,
  queryTeTunnelRecordRoute,
} from "@/api/modules/network"

const router = useRouter()
const taskTableRef = ref()
const taskList = ref<any[]>([])
const loading = ref(false)
const linkLoading = ref(false)
const opticalDialogVisible = ref(false)
const opticalLoading = ref(false)
const currentOptical = ref<any>(null)
const selectedTaskId = ref("")
const nodeMap = ref<Record<string, { city: string; node_id: string; ports: any[] }>>({})

const PORT_LOCATION_MAP: Record<string, { shelf: number; slot: number; subcard: number; port: number }> = {
  "50266127": { shelf: 0, slot: 2, subcard: 255, port: 15 },
  "50266126": { shelf: 0, slot: 2, subcard: 255, port: 14 },
  "167706640": { shelf: 0, slot: 9, subcard: 255, port: 16 },
  "167706639": { shelf: 0, slot: 9, subcard: 255, port: 15 },
  "285147138": { shelf: 0, slot: 10, subcard: 255, port: 2 },
  "285147137": { shelf: 0, slot: 10, subcard: 255, port: 1 },
}

const PORT_PAIR_BY_NODE: Record<string, { srcLtp: string; dstLtp: string }> = {
  "0.19.95.36->0.19.32.18": { srcLtp: "50266127", dstLtp: "167706640" },
  "0.19.32.18->0.19.95.36": { srcLtp: "167706640", dstLtp: "50266127" },
  "0.19.95.36->0.20.68.207": { srcLtp: "50266126", dstLtp: "285147138" },
  "0.20.68.207->0.19.95.36": { srcLtp: "285147138", dstLtp: "50266126" },
  "0.19.32.18->0.20.68.207": { srcLtp: "167706639", dstLtp: "285147137" },
  "0.20.68.207->0.19.32.18": { srcLtp: "285147137", dstLtp: "167706639" },
}

const statusMap: Record<string, string> = {
  RUNNING: "success",
  PENDING: "warning",
  COMPLETED: "info",
  FAILED: "danger",
}

const selectedTask = computed(() =>
  taskList.value.find((task) => task.taskId === selectedTaskId.value) || null
)

const recordRouteLsps = computed(() => selectedTask.value?._recordRoute?.lsps || [])
const tunnelStateTag = computed(() =>
  currentOptical.value?.tunnelState?.includes("up") ? "success" : "warning"
)
const svcStateTag = computed(() =>
  currentOptical.value?.svcState?.includes("up") ? "success" : "warning"
)

function getPortLocation(ltpId: unknown) {
  return PORT_LOCATION_MAP[String(ltpId ?? "").trim()] || null
}

function portLocationFields(ltpId: unknown) {
  const location = getPortLocation(ltpId)
  if (!location) return null
  return [
    { label: "子架", value: location.shelf },
    { label: "板位", value: location.slot },
    { label: "子卡", value: location.subcard },
    { label: "端口", value: location.port },
  ]
}

function formatLinkTpId(ltpId: unknown) {
  const location = getPortLocation(ltpId)
  if (location) {
    return `${location.shelf}-${location.slot}-${location.subcard}-${location.port}`
  }
  const raw = String(ltpId ?? "").trim()
  return raw || "-"
}

/**
 * 链路预览只展示首尾 OTN 节点。接入真实控制器后，如果
 * record-route-subobject 返回首尾之间的路由节点，本函数会自动保留并展示它们。
 */
function displayRouteRecords(lsp: any) {
  const records = Array.isArray(lsp?.["record-route-subobject"])
    ? lsp["record-route-subobject"]
    : []
  const lastIndex = records.length - 1
  const isPreview = selectedTask.value?._recordRoute?.dataSource === "preview"

  return records.flatMap((record: any, index: number) => {
    const isSource = index === 0
    const isDestination = index === lastIndex
    const isTransit = !isSource && !isDestination

    // 当前没有真实路由节点数据，不展示预览模板中的中间节点。
    if (isPreview && isTransit) return []

    const position = isSource ? "source-node" : isDestination ? "destination-node" : "transit-node"
    const nodeId = String(record?.["node-id"] || "-").trim()
    const nodeName = isSource
      ? selectedTask.value?.pInstance?.node || cityOfNode(nodeId) || "源节点"
      : isDestination
        ? selectedTask.value?.dInstance?.node || cityOfNode(nodeId) || "宿节点"
        : cityOfNode(nodeId) || record?.["node-name"] || "路由节点"
    const rawLinkTpId = isSource
      ? selectedTask.value?.srcLtp
      : isDestination
        ? selectedTask.value?.dstLtp
        : record?.["link-tp-id"]

    return [{
      order: index,
      position,
      nodeName,
      nodeId,
      linkTpId: formatLinkTpId(rawLinkTpId),
    }]
  })
}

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
    const res: any = await getCityNodeMap()
    const data = res?.data || res
    nodeMap.value = data.nodes || {}
  } catch {
    nodeMap.value = {}
  }
}

function cityOfNode(nodeId: string) {
  return Object.values(nodeMap.value).find((node) => node.node_id === nodeId)?.city || ""
}

function routeDisplayTitle(row: any) {
  const sourceCity = row?.pInstance?.node || "源端"
  const destCity = row?.dInstance?.node || "宿端"
  return `${sourceCity}-${destCity}`
}

function sameRoute(history: any, source: string, destination: string) {
  return history.pNodeId === source && history.dNodeId === destination
}

function tunnelRoute(tunnel: any) {
  return `${tunnel.source || ""}->${tunnel.destination || ""}`
}

function tunnelTime(tunnel: any) {
  const value = Date.parse(tunnel["create-time"] || "")
  return Number.isFinite(value) ? value : 0
}

async function fetchTaskList() {
  loading.value = true
  try {
    const res: any = await getTaskList()
    const tunnels = Array.isArray(res?.data) ? res.data : []
    const history = readDeployHistory()
    const backendTunnelNames = new Set(
      tunnels.map((tunnel: any) => tunnel["tunnel-name"] || tunnel.name).filter(Boolean)
    )
    const historyWithLiveTunnel = history.filter((item: any) =>
      item.tunnelName && backendTunnelNames.has(item.tunnelName)
    )
    const directDeploymentTunnels = tunnels.filter((tunnel: any) =>
      /^tunnel-(guangzhou|shaoguan|shenzhen)_(guangzhou|shaoguan|shenzhen)-/i.test(
        tunnel["tunnel-name"] || tunnel.name || ""
      )
    )
    const seenTunnelNames = new Set<string>()

    taskList.value = tunnels.flatMap((tunnel: any, index: number) => {
      const tunnelName = tunnel["tunnel-name"] || tunnel.name || `T${index + 1}`
      if (seenTunnelNames.has(tunnelName)) return []
      seenTunnelNames.add(tunnelName)

      const source = tunnel.source || ""
      const destination = tunnel.destination || ""
      const exactHistory = [...history].reverse().find((item: any) => item.tunnelName === tunnelName)
      const routeHistory = [...history].reverse().find((item: any) => sameRoute(item, source, destination))

      // 兼容旧版本：同一次部署曾额外生成一条没有历史记录的编排隧道。
      const isLegacyDuplicate = !exactHistory && historyWithLiveTunnel.some(
        (item: any) => sameRoute(item, source, destination)
      )
      const isLegacyWorkflowDuplicate =
        /^tunnel-[0-9a-f]{8}$/i.test(tunnelName)
        && directDeploymentTunnels.some((direct: any) =>
          tunnelRoute(direct) === tunnelRoute(tunnel)
          && Math.abs(tunnelTime(direct) - tunnelTime(tunnel)) <= 120_000
        )
      if (isLegacyDuplicate || isLegacyWorkflowDuplicate) return []

      const matched = exactHistory || routeHistory
      const sourceCity = matched?.pCityLabel || cityOfNode(source) || matched?.pCity || source
      const destCity = matched?.dCityLabel || cityOfNode(destination) || matched?.dCity || destination
      const provisioningState = tunnel["provisioning-state"] || ""
      const oduType =
        tunnel["te-bandwidth"]?.["ietf-otn-tunnel:odu-type"]
        || matched?.oduType
        || ""
      const clientSignal =
        tunnel["te-bandwidth"]?.["ietf-otn-tunnel:connection-bandwidth"]
        || ""
      const inferredPortPair = PORT_PAIR_BY_NODE[`${source}->${destination}`]

      return [{
        taskId: tunnelName,
        taskName: matched?.taskName || `P/D 推理服务-${index + 1}`,
        tunnelName,
        clientSvcName: matched?.clientSvcName || "",
        pInstance: {
          node: sourceCity,
          cluster: `Prefill · ${matched?.pGpuCount || 1} GPU`,
        },
        dInstance: {
          node: destCity,
          cluster: `Decode · ${matched?.dGpuCount || 1} GPU`,
        },
        pGpuCount: matched?.pGpuCount || 1,
        dGpuCount: matched?.dGpuCount || 1,
        srcLtp: matched?.srcLtp || inferredPortPair?.srcLtp || "",
        dstLtp: matched?.dstLtp || inferredPortPair?.dstLtp || "",
        status: provisioningState.includes("up") ? "RUNNING" : "PENDING",
        pathDelay: tunnel.path_delay ?? tunnel.delay ?? 500,
        _tunnelSnapshot: {
          source,
          destination,
          sourceCity,
          destCity,
          oduType,
          clientSignal,
        },
      }]
    })

    const nextSelected = taskList.value.find((task) => task.taskId === selectedTaskId.value)
      || taskList.value[0]
      || null
    if (nextSelected) {
      await nextTick()
      taskTableRef.value?.setCurrentRow(nextSelected)
      await selectTask(nextSelected)
    } else {
      selectedTaskId.value = ""
    }
  } catch (error) {
    console.error(error)
    taskList.value = []
    ElMessage.error("获取任务列表失败")
  } finally {
    loading.value = false
  }
}

async function selectTask(row: any) {
  if (!row) return
  selectedTaskId.value = row.taskId
  taskTableRef.value?.setCurrentRow(row)
  if (row._recordRoute?.loaded) return

  linkLoading.value = true
  try {
    const snapshot = row._tunnelSnapshot || {}
    const response = await queryTeTunnelRecordRoute(
      row.tunnelName,
      snapshot.source,
      snapshot.destination
    )
    row._recordRoute = {
      loaded: true,
      ...response,
    }
  } catch (error) {
    console.error(error)
    ElMessage.error("加载链路信息失败")
  } finally {
    linkLoading.value = false
  }
}

async function queryOpticalNetwork(row: any) {
  if (!row.tunnelName) {
    ElMessage.warning("该任务没有关联光网隧道")
    return
  }
  opticalDialogVisible.value = true
  opticalLoading.value = true
  currentOptical.value = null
  try {
    const tunnelResponse: any = await getTeTunnelDetail(row.tunnelName)
    const tunnel =
      tunnelResponse?.["ietf-te:tunnel"]?.[0]
      || tunnelResponse?.data
      || {}

    let service: any = null
    if (row.clientSvcName) {
      try {
        const serviceResponse: any = await getODUkService(row.clientSvcName)
        service =
          serviceResponse?.["ietf-trans-client-service:client-svc-instances"]?.[0]
          || serviceResponse?.data
          || null
      } catch (error) {
        // 隧道可独立查询；透传业务尚未成功创建时在界面显示“未创建”。
        console.warn("ODUk 透传业务尚未创建或查询失败", error)
      }
    }

    const snapshot = row._tunnelSnapshot || {}
    const source = tunnel.source || snapshot.source || "-"
    const destination = tunnel.destination || snapshot.destination || "-"
    const sourceCity = snapshot.sourceCity || cityOfNode(source) || row.pInstance?.node || "源端"
    const destCity = snapshot.destCity || cityOfNode(destination) || row.dInstance?.node || "宿端"
    const routeTitle = `${sourceCity}-${destCity}`
    const tunnelIsUp = Boolean(
      tunnel["provisioning-state"]?.includes("up")
      || tunnel["provisioning-state"] === "up"
    )
    const serviceCreated = Boolean(service && (service["client-svc-name"] || row.clientSvcName))
    const serviceIsUp = Boolean(service?.["provisioning-state"]?.includes("up"))
    currentOptical.value = {
      // 仅转换界面展示名；查询接口仍使用 row.tunnelName 中的唯一标识。
      tunnelName: `${routeTitle}隧道`,
      tunnelState: tunnelIsUp ? "up（激活）" : "down（未激活）",
      source,
      destination,
      sourceCity,
      destCity,
      clientSvcName: `${routeTitle}业务`,
      svcState: tunnelIsUp && serviceCreated && serviceIsUp
        ? "up（激活）"
        : serviceCreated
          ? "down（未激活）"
          : "未创建",
      srcNodeId: service?.["src-access-ports"]?.["access-node-id"] || "-",
      dstNodeId: service?.["dst-access-ports"]?.["access-node-id"] || "-",
      latency: service?.["pm-state"]?.latency ?? "",
    }
  } catch (error) {
    console.error(error)
    ElMessage.error("查询光网络失败")
  } finally {
    opticalLoading.value = false
  }
}

async function handleCancel(row: any) {
  try {
    await ElMessageBox.confirm(
      `确定删除任务“${row.taskName}”吗？删除后将释放对应端口。`,
      "删除任务",
      {
        confirmButtonText: "确定删除",
        cancelButtonText: "保留任务",
        type: "warning",
      }
    )
    loading.value = true
    await cancelTask(row.taskId)
    const history = readDeployHistory().filter((item: any) => item.tunnelName !== row.tunnelName)
    localStorage.setItem("deploy_history", JSON.stringify(history))
    ElMessage.success("任务已删除，端口已释放")
    await fetchTaskList()
  } catch (error: any) {
    if (error !== "cancel") {
      console.error(error)
      ElMessage.error("删除任务失败")
    }
  } finally {
    loading.value = false
  }
}

onMounted(async () => {
  await fetchNodeMap()
  await fetchTaskList()
})
</script>

<style scoped lang="scss">
.task-page {
  .page-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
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

  .model-alert {
    margin-bottom: 16px;
  }

  .task-table-card {
    margin-bottom: 18px;

    :deep(.el-table__row) {
      cursor: pointer;
    }
  }

  .task-name-cell {
    display: flex;
    align-items: center;
    gap: 8px;
    font-weight: 600;
  }

  .cell-sub {
    margin-top: 5px;
    color: #909399;
    font-size: 12px;
  }

  .link-card {
    border-radius: 14px;

    .link-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;

      strong {
        font-size: 17px;
      }

      span {
        margin-left: 14px;
        color: #909399;
        font-size: 13px;
      }
    }

    .link-tags {
      display: flex;
      gap: 8px;
    }
  }

  .task-summary {
    display: grid;
    grid-template-columns: repeat(7, minmax(90px, 1fr));
    gap: 10px;
    margin-bottom: 18px;

    > div {
      padding: 10px 12px;
      background: #f5f7fa;
      border-radius: 8px;

      span,
      strong {
        display: block;
      }

      span {
        margin-bottom: 4px;
        color: #909399;
        font-size: 12px;
      }
    }

    .port-summary {
      grid-column: span 2;
    }
  }

  .port-location {
    display: grid;
    grid-template-columns: repeat(4, minmax(42px, 1fr));
    gap: 6px;
    margin-top: 7px;

    > div {
      padding: 6px 4px;
      text-align: center;
      border: 1px solid #d9ecff;
      border-radius: 7px;
      background: #fff;
    }

    small,
    b {
      display: block;
    }

    small {
      color: #909399;
      font-size: 10px;
    }

    b {
      margin-top: 2px;
      color: #337ecc;
      font-size: 13px;
    }
  }

  .link-canvas {
    display: grid;
    grid-template-columns: 150px minmax(420px, 1fr) 150px;
    align-items: center;
    gap: 18px;
    min-height: 230px;
    padding: 20px 24px;
    overflow-x: auto;
    border: 1px solid #dcdfe6;
    border-radius: 22px;
    background:
      radial-gradient(circle at 15% 25%, rgba(64, 158, 255, 0.1), transparent 26%),
      radial-gradient(circle at 85% 75%, rgba(103, 194, 58, 0.1), transparent 26%),
      #fbfdff;
  }

  .dc-endpoint {
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;

    strong {
      margin-top: 10px;
      color: #303133;
    }

    small {
      margin-top: 4px;
      color: #909399;
    }
  }

  .dc-icon {
    position: relative;
    width: 66px;
    height: 72px;
    border: 2px solid #409eff;
    border-radius: 7px;
    background: #fff;

    span {
      position: absolute;
      top: 18px;
      left: 13px;
      width: 36px;
      height: 31px;
      border: 2px solid #1677a6;
      border-top: 0;
      border-radius: 0 0 50% 50% / 0 0 22% 22%;

      &::before {
        content: "";
        position: absolute;
        top: -8px;
        left: -2px;
        width: 36px;
        height: 14px;
        border: 2px solid #1677a6;
        border-radius: 50%;
        background: #ecf5ff;
      }
    }
  }

  .destination .dc-icon {
    border-color: #67c23a;
  }

  .route-stack {
    display: flex;
    flex-direction: column;
    justify-content: space-around;
    gap: 22px;
    min-width: 560px;
    min-height: 250px;
  }

  .route-row {
    position: relative;
    padding-top: 24px;

    .route-label {
      position: absolute;
      top: 0;
      left: 50%;
      z-index: 2;
      padding: 0 8px;
      transform: translateX(-50%);
      color: #303133;
      font-weight: 700;
      background: #fbfdff;
    }
  }

  .route-line {
    position: relative;
    display: flex;
    align-items: flex-start;
    justify-content: space-around;
    gap: 20px;
    min-height: 94px;

    &::before {
      content: "";
      position: absolute;
      top: 16px;
      right: 0;
      left: 0;
      border-top: 2px solid #303133;
    }
  }

  .backup .route-line::before {
    border-top-style: dashed;
    border-top-color: #606266;
  }

  .route-node {
    position: relative;
    z-index: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    min-width: 156px;

    .route-index {
      display: grid;
      place-items: center;
      min-width: 42px;
      height: 30px;
      padding: 0 8px;
      border: 2px solid #303133;
      border-radius: 16px;
      color: #303133;
      font-size: 12px;
      font-weight: 700;
      background: #fff;
    }

    .route-fields {
      width: 100%;
      margin-top: 8px;
      padding: 7px 9px;
      border: 1px solid #dcdfe6;
      border-radius: 7px;
      background: rgba(255, 255, 255, 0.94);
      box-shadow: 0 2px 7px rgba(31, 45, 61, 0.06);
    }

    small {
      display: grid;
      grid-template-columns: 64px 1fr;
      gap: 5px;
      color: #303133;
      font-family: Consolas, "Courier New", monospace;
      font-size: 11px;
      white-space: nowrap;

      + small {
        margin-top: 4px;
      }

      b {
        color: #909399;
        font-family: inherit;
        font-weight: 500;
      }
    }
  }

  .backup .route-node .route-index {
    border-color: #909399;
    color: #606266;
  }

  .backup {
    opacity: 0.62;

    .route-label {
      color: #909399;
    }

    .backup-line {
      min-height: 46px;
    }
  }

  .link-footnote {
    display: flex;
    flex-wrap: wrap;
    gap: 18px;
    margin-top: 14px;
    color: #606266;
    font-size: 12px;
  }

  .link-empty {
    padding: 36px 0;
    border: 1px dashed #dcdfe6;
    border-radius: 12px;
    background: #fff;
  }

  .detail-section {
    margin-bottom: 16px;
  }
}

@media (max-width: 1100px) {
  .task-page {
    .task-summary {
      grid-template-columns: repeat(3, 1fr);
    }

    .link-canvas {
      grid-template-columns: 120px minmax(560px, 1fr) 120px;
    }
  }
}
</style>
