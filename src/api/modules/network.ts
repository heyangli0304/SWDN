import http from "@/api"

// 辅助接口（前端用）
export function getNodePorts() {
  return http.get<any>("/api/v1/actn/node-ports")
}

export function getCityNodeMap() {
  return http.get<any>("/api/v1/actn/node-ports")
}

// 7.2.1 预置 OTN TE 隧道
export function createTeTunnel(data: {
  "ietf-te:tunnel": Array<{
    name: string
    title?: string
    encoding?: string
    "switching-type"?: string
    "provisioning-state"?: string
    source: string
    destination: string
    "te-bandwidth"?: any
    protection?: any
    restoration?: any
    "te-topology-identifier"?: any
    "p2p-primary-paths"?: any
  }>
}) {
  return http.post<any>("/restconf/data/ietf-te:te/tunnels", data)
}

// 6.2.2 查询指定 OTN TE 隧道
export function getTeTunnelDetail(tunnel_name: string) {
  const encodedName = encodeURIComponent(tunnel_name)
  return http.get<any>(`/restconf/data/ietf-te:te/tunnels/tunnel=${encodedName}`)
}

export interface RecordRouteSubobject {
  index: number
  "node-id": string
  "link-tp-id": string | number
}

export interface TunnelRecordRouteLsp {
  role: "primary" | "backup"
  label: string
  "tunnel-id": string
  "lsp-id": string
  "record-route-subobject": RecordRouteSubobject[]
}

export interface TunnelRecordRouteResult {
  tunnelName: string
  dataSource: "preview" | "controller"
  queryEndpoint: string
  lsps: TunnelRecordRouteLsp[]
}

/**
 * 预留：查询指定 OTN TE 隧道后，从控制器响应的
 * state.lsps.lsp[].lsp-record-route-subobjects.record-route-subobject 中取值。
 *
 * 接入真实控制器时，只需把本函数的预览数据替换为 getTeTunnelDetail(tunnelName)
 * 并解析上述字段；任务页面无需再改展示逻辑。
 */
export async function queryTeTunnelRecordRoute(
  tunnelName: string,
  sourceNodeId: string,
  destinationNodeId: string
): Promise<TunnelRecordRouteResult> {
  const routeKey = `${sourceNodeId}->${destinationNodeId}`
  const routeTemplates: Record<string, {
    primary: Array<[string, number]>
    backup: Array<[string, number]>
  }> = {
    "0.19.95.36->0.19.32.18": {
      primary: [["0.19.95.36", 1], ["0.19.32.18", 1]],
      backup: [["0.19.95.36", 3], ["0.20.68.207", 2], ["0.19.32.18", 2]],
    },
    "0.19.32.18->0.19.95.36": {
      primary: [["0.19.32.18", 1], ["0.19.95.36", 1]],
      backup: [["0.19.32.18", 2], ["0.20.68.207", 1], ["0.19.95.36", 3]],
    },
    "0.19.95.36->0.20.68.207": {
      primary: [["0.19.95.36", 3], ["0.20.68.207", 1]],
      backup: [["0.19.95.36", 1], ["0.19.32.18", 2], ["0.20.68.207", 2]],
    },
    "0.20.68.207->0.19.95.36": {
      primary: [["0.20.68.207", 1], ["0.19.95.36", 3]],
      backup: [["0.20.68.207", 2], ["0.19.32.18", 1], ["0.19.95.36", 1]],
    },
    "0.19.32.18->0.20.68.207": {
      primary: [["0.19.32.18", 2], ["0.20.68.207", 2]],
      backup: [["0.19.32.18", 1], ["0.19.95.36", 3], ["0.20.68.207", 1]],
    },
    "0.20.68.207->0.19.32.18": {
      primary: [["0.20.68.207", 2], ["0.19.32.18", 2]],
      backup: [["0.20.68.207", 1], ["0.19.95.36", 1], ["0.19.32.18", 1]],
    },
  }
  const template = routeTemplates[routeKey] || {
    primary: [[sourceNodeId, 0], [destinationNodeId, 0]],
    backup: [[sourceNodeId, 0], [destinationNodeId, 0]],
  }
  const toSubobjects = (items: Array<[string, number]>): RecordRouteSubobject[] =>
    items.map(([nodeId, linkTpId], index) => ({
      index: index + 1,
      "node-id": nodeId,
      "link-tp-id": linkTpId,
    }))

  return Promise.resolve({
    tunnelName,
    dataSource: "preview",
    queryEndpoint: `/restconf/data/ietf-te:te/tunnels/tunnel=${encodeURIComponent(tunnelName)}`,
    lsps: [
      {
        role: "primary",
        label: "主用",
        "tunnel-id": "controller-provided",
        "lsp-id": "controller-provided-primary",
        "record-route-subobject": toSubobjects(template.primary),
      },
      {
        role: "backup",
        label: "备用",
        "tunnel-id": "controller-provided",
        "lsp-id": "controller-provided-backup",
        "record-route-subobject": toSubobjects(template.backup),
      },
    ],
  })
}

// 6.2.9 删除指定 OTN TE 隧道
export function deleteTeTunnel(tunnel_name: string) {
  const encodedName = encodeURIComponent(tunnel_name)
  return http.delete<any>(`/restconf/data/ietf-te:te/tunnels/tunnel=${encodedName}`)
}

// 7.2.3 创建 ODUk 透传业务
export function createODUkService(data: {
  "ietf-trans-client-service:client-svc-instances": Array<{
    "client-svc-name": string
    "client-svc-title"?: string
    "access-provider-id"?: string
    "access-client-id"?: string
    "access-topology-id"?: string
    "src-access-ports"?: any
    "dst-access-ports"?: any
    "admin-status"?: string
    "svc-tunnels"?: any[]
  }>
}) {
  return http.post<any>("/restconf/data/ietf-trans-client-service:client-svc", data)
}

// 7.2.9 查询指定透传业务
export function getODUkService(client_svc_name: string) {
  const encodedName = encodeURIComponent(client_svc_name)
  return http.get<any>(`/restconf/data/ietf-trans-client-service:client-svc/client-svc-instances=${encodedName}`)
}

// 7.2.12 删除指定透传业务
export function deleteODUkService(client_svc_name: string) {
  const encodedName = encodeURIComponent(client_svc_name)
  return http.delete<any>(`/restconf/data/ietf-trans-client-service:client-svc/client-svc-instances=${encodedName}`)
}

// 拓扑辅助接口（前端用，非报文原生）
export function getSimplifiedTopology() {
  return http.get<any>("/api/v1/actn/topology")
}

export function getNetworkTopology() {
  return http.get<any>("/api/v1/actn/network-topology")
}

// 列表查询（前端用，非报文原生）
export function listTeTunnels() {
  return http.get<any>("/api/v1/actn/te/tunnels")
}

export function listODUkServices() {
  return http.get<any>("/api/v1/actn/oduk/services")
}
