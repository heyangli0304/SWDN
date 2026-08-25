<template>
  <div class="dashboard-page">
    <div class="page-header">
      <h2>资源概况</h2>
      <el-button @click="refreshData" :loading="loading" icon="Refresh">刷新</el-button>
    </div>

    <div class="toolbar">
      <el-radio-group v-model="viewMode" @change="handleViewChange">
        <el-radio-button value="card">卡片视图</el-radio-button>
        <el-radio-button value="table">表格视图</el-radio-button>
      </el-radio-group>

      <el-tag type="info">共 {{ clusterList.length }} 个集群</el-tag>
    </div>

    <div v-if="viewMode === 'card'" class="card-view">
      <el-row :gutter="16" class="cluster-cards">
        <el-col :span="8" v-for="cluster in clusterList" :key="cluster.name">
          <ResourceCard
            :title="cluster.name"
            :status="cluster.status"
            :stats="[
              { label: 'GPU总数', value: cluster.totalGpu },
              { label: 'GPU可用', value: cluster.availableGpu, color: cluster.availableGpu > 0 ? '#67c23a' : '#f56c6c' },
              { label: '节点数', value: cluster.totalNode },
              { label: '可用节点', value: cluster.availableNode }
            ]"
          />
        </el-col>
      </el-row>
    </div>

    <!-- 表格视图 -->
    <div v-if="viewMode === 'table'" class="table-view">
      <el-table
        :data="clusterList"
        style="width: 100%"
        stripe
        :header-cell-style="{ background: '#f5f7fa', color: '#606266' }"
      >
        <el-table-column prop="name" label="集群名称" width="180" />
        <el-table-column prop="status" label="状态" width="100">
          <template #default="{ row }">
            <el-tag :type="getStatusType(row.status)" size="small">
              {{ getStatusText(row.status) }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="totalGpu" label="GPU总数" width="100" sortable />
        <el-table-column prop="availableGpu" label="GPU可用" width="100" sortable>
          <template #default="{ row }">
            <span :style="{ color: row.availableGpu > 0 ? '#67c23a' : '#f56c6c', fontWeight: 'bold' }">
              {{ row.availableGpu }}
            </span>
          </template>
        </el-table-column>
        <el-table-column prop="totalNode" label="节点总数" width="100" sortable />
        <el-table-column prop="availableNode" label="可用节点" width="100" sortable>
          <template #default="{ row }">
            <span :style="{ color: row.availableNode > 0 ? '#67c23a' : '#f56c6c' }">
              {{ row.availableNode }}
            </span>
          </template>
        </el-table-column>
        <el-table-column label="GPU使用率" width="150">
          <template #default="{ row }">
            <el-progress
              :percentage="getGpuUsageRate(row)"
              :color="getProgressColor(getGpuUsageRate(row))"
              :stroke-width="8"
            />
          </template>
        </el-table-column>
      </el-table>
    </div>

    <!-- 图表区域 -->
    <el-row :gutter="16" class="chart-row">
      <el-col :span="12">
        <el-card>
          <template #header>
            <span>GPU资源分布</span>
          </template>
          <div ref="gpuChartRef" style="height: 300px"></div>
        </el-card>
      </el-col>
      <el-col :span="12">
        <el-card>
          <template #header>
            <span>网络资源状态</span>
          </template>
          <div ref="networkChartRef" style="height: 300px"></div>
        </el-card>
      </el-col>
    </el-row>


  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, onUnmounted } from "vue"
import * as echarts from "echarts"
import ResourceCard from "@/components/ResourceCard.vue"
import { getClusterOverview } from "@/api/modules/resource"

const loading = ref(false)
const clusterList = ref<any[]>([])
const viewMode = ref<"card" | "table">("card")

const gpuChartRef = ref<HTMLDivElement>()
const networkChartRef = ref<HTMLDivElement>()
let gpuChart: echarts.ECharts | null = null
let networkChart: echarts.ECharts | null = null

const requiredDcDefaults = [
  { key: "shaoguan", name: "韶关 DC", status: "online", totalGpu: 8, availableGpu: 4, totalNode: 4, availableNode: 2, bandwidth: 100 },
  { key: "shenzhen", name: "深圳 DC", status: "online", totalGpu: 12, availableGpu: 6, totalNode: 6, availableNode: 3, bandwidth: 150 },
  { key: "guangzhou", name: "广州 DC", status: "online", totalGpu: 16, availableGpu: 10, totalNode: 8, availableNode: 5, bandwidth: 200 },
]

function dcKey(name = "") {
  const normalized = name.toLowerCase().replace(/[\s_-]/g, "")
  if (normalized.includes("shaoguan") || normalized.includes("韶关")) return "shaoguan"
  if (normalized.includes("shenzhen") || normalized.includes("深圳")) return "shenzhen"
  if (normalized.includes("guangzhou") || normalized.includes("广州")) return "guangzhou"
  return ""
}

function normalizeDcList(clusters: any[]) {
  const apiByCity = new Map(clusters.map((cluster) => [dcKey(cluster.name), cluster]))
  return requiredDcDefaults.map((fallback) => ({
    ...fallback,
    ...(apiByCity.get(fallback.key) || {}),
    key: fallback.key,
    name: fallback.name,
  }))
}

function getStatusType(status: string) {
  if (status === "online") return "success"
  if (status === "warning") return "warning"
  if (status === "offline") return "danger"
  return "info"
}

function getStatusText(status: string) {
  if (status === "online") return "在线"
  if (status === "warning") return "告警"
  if (status === "offline") return "离线"
  return "未知"
}

function getGpuUsageRate(cluster: any) {
  if (cluster.totalGpu === 0) return 0
  return Math.round((cluster.totalGpu - cluster.availableGpu) / cluster.totalGpu * 100)
}

function getProgressColor(percentage: number) {
  if (percentage < 50) return '#67c23a'
  if (percentage < 80) return '#e6a23c'
  return '#f56c6c'
}

function handleViewChange() {
  renderCharts()
}

async function refreshData() {
  loading.value = true
  try {
    const res: any = await getClusterOverview()
    if (res?.respBody?.data && Array.isArray(res.respBody.data)) {
      const apiClusters = res.respBody.data.map((cluster: any) => {
        const nodeMetrics = cluster.node_metrics_info?.[0] || {}
        const cardInfo = nodeMetrics.card_info?.[0] || {}
        return {
          name: cluster.cluster_name || "未知集群",
          status: cluster.control_plane_status === 1 ? "online" : "offline",
          totalGpu: cardInfo.card_total_count || cluster.total_card || 0,
          availableGpu: cardInfo.card_available_count || 0,
          totalNode: cluster.total_node || 0,
          availableNode: nodeMetrics.node_available_count || 0,
          bandwidth: nodeMetrics.net_info?.nic_speed_gbps || 100,
        }
      })
      clusterList.value = normalizeDcList(apiClusters)
    } else {
      clusterList.value = getMockClusters()
    }
  } catch (error) {
    console.error("获取资源概况失败:", error)
    clusterList.value = getMockClusters()
  } finally {
    loading.value = false
    renderCharts()
  }
}

function getMockClusters() {
  return requiredDcDefaults.map((cluster) => ({ ...cluster }))
}

function renderCharts() {
  if (gpuChartRef.value && !gpuChart) gpuChart = echarts.init(gpuChartRef.value)
  if (networkChartRef.value && !networkChart) networkChart = echarts.init(networkChartRef.value)

  gpuChart?.setOption({
    tooltip: { trigger: "item", formatter: "{b}: {c} ({d}%)" },
    legend: { orient: "vertical", left: "left" },
    series: [{
      type: "pie",
      radius: ["40%", "70%"],
      center: ["60%", "50%"],
      data: clusterList.value.map(c => ({ name: c.name, value: c.availableGpu })),
      emphasis: { itemStyle: { shadowBlur: 10, shadowOffsetX: 0, shadowColor: "rgba(0,0,0,0.5)" } },
      label: { show: false },
      labelLine: { show: false }
    }]
  }, true)

  networkChart?.setOption({
    tooltip: { trigger: "axis", axisPointer: { type: "shadow" } },
    grid: { left: "15%", right: "10%", bottom: "10%", top: "10%", containLabel: true },
    xAxis: { type: "value", name: "带宽(Gbps)", axisLabel: { formatter: "{value}" } },
    yAxis: { type: "category", data: clusterList.value.map(c => c.name), inverse: true },
    series: [{
      type: "bar",
      data: clusterList.value.map(c => c.bandwidth),
      itemStyle: {
        color: new echarts.graphic.LinearGradient(0, 0, 1, 0, [
          { offset: 0, color: "#409eff" },
          { offset: 1, color: "#79bbff" }
        ])
      },
      barWidth: "60%",
      label: { show: true, position: "right", formatter: "{c} Gbps" }
    }]
  }, true)
}

onMounted(() => refreshData())
onUnmounted(() => {
  gpuChart?.dispose()
  networkChart?.dispose()
})
</script>

<style scoped lang="scss">
.dashboard-page {
  padding: 20px;

  .page-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 16px;

    h2 { margin: 0; }
  }

  .toolbar {
    display: flex;
    align-items: center;
    gap: 16px;
    margin-bottom: 16px;
    padding: 12px 16px;
    background: #fff;
    border-radius: 8px;
    box-shadow: 0 1px 4px rgba(0,0,0,0.08);
  }

  .card-view {
    .cluster-cards {
      margin-bottom: 16px;
    }
  }

  .table-view {
    background: #fff;
    border-radius: 8px;
    padding: 16px;
    margin-bottom: 16px;
  }

  .chart-row {
    margin-top: 16px;
  }
}
</style>
