import http from "@/api"

export function submitPDDeploy(data: {
  source_node: string
  dest_node: string
  model_name: string
  task_name: string
  odu_type?: string
  bandwidth?: string
  p_cluster?: string
  d_cluster?: string
  tunnel_name?: string
  p_gpu_count?: number
  d_gpu_count?: number
}) {
  return http.post<any>("/api/v1/orchestrator/pd/deploy", data)
}

export function rollbackPDDeploy(tunnel_name: string) {
  return http.post<any>("/api/v1/orchestrator/pd/rollback", { tunnel_name })
}

export function cancelTask(tunnel_name: string) {
  // 调用 6.2.9 删除指定 OTN TE 隧道（RESTCONF）
  const encodedName = encodeURIComponent(tunnel_name)
  return http.delete<any>(`/restconf/data/ietf-te:te/tunnels/tunnel=${encodedName}`)
}

export function getTaskList() {
  // 调用辅助列表接口
  return http.get<any>("/api/v1/actn/te/tunnels")
}

export function getTaskDetail(tunnel_name: string) {
  // 调用 6.2.2 查询指定 OTN TE 隧道（RESTCONF）
  const encodedName = encodeURIComponent(tunnel_name)
  return http.get<any>(`/restconf/data/ietf-te:te/tunnels/tunnel=${encodedName}`)
}
