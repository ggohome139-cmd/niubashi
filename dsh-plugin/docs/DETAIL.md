# 牛巴士合同桥

连接牛巴士 H5 与 DSH MCP。合同正文只写入本机项目的 `.niubashi-contract.json`，通过 `get_contract` 读取，并通过 `submit_contract` 回传明确字段、原文依据和风险提示。

使用时在牛巴士点击“合同识别”，提交合同后在 DSH 发送“分析牛巴士合同”。网页收到结果后仍需用户核对确认，不会自动修改参数。
