# 李xx
![证件照](./image/profile-photo-20260609171408154.png)

**Phone:138xxxx8888｜Email: | Blog:xxx**

## 教育经历
**xx大学 - 本科  `211/双一流`    （20xx.09-20xx.07）**
计算机科学与技术

## 项目经验
**一、 Al 超级智能体(Al Agent 项目）**
**项目描述：**基于 Spring Boot3 ＋Spring Al + RAG +工具调用+MCP 的企业级 AI 智能体。支持多轮对话、记忆持久化、RAG 知识库检索，基于ReAct模式能够自主思考并调用工具完成复杂任务，如利用联网搜索、资源下载、PDF生成工具制定计划并生成文档。
**主要工作：**

1. 利用 Spring Al 框架接入通义、Ollama 等 5 种 Al大模型，封装统一调用接口实现灵活切换，通过Ollama 本地部署处理简单对话，API 调用成本降低 60%
2. 通过 Spring AI 的 ChatMemory +Advisor实现多轮对话记忆，并自实现了基于MySQL +Redis +Kryo 高性能序列化的记忆持久化方案，服务重启后对话上下文恢复率达99%以上
3. 基于SpringAI构建完整的RAG知识库,实现文档ETL处理、PGvector向量存储、自动元信息标注、多查询扩展和查询重写，知识问答准确率相比纯大模型提升45%
4. 利用 Spring AI的@Tool注解实现了联网搜索、网页抓取、PDF 生成、资源下载等6种工具调用，并基于单例模式实现集中式工具注册管理；通过ToolContext上下文传递用户身份信息，结合参数校验防止工具调用幻觉导致的无效执行 
5. 利用 Spring Al 开发了图片搜索MCP服务，实现Stdio 和SSE 双传输模式并以Serverless方式部署，便于其他 AI 项目接入

---

**二.AI热点监控工具(AI应用开发项目）**
**项目介绍**：基于 Express5+React 19 +OpenRouter +Socket.io 的 Al 驱动热点监控工具。支持多数据源聚合采集、Al 内容审核、
WebSocket实时推送,并将热点监控能力封装为Agent Skills,支持在Cursor、GitHub Copilot 等多种Al编程工具中复用。
**主要工作**：

1. 使用 GitHub Copilot +MCP +Agent Skills 进行 AI 辅助开发,遵循企业级 Al 工程流程,通过 Git 保障每个迭代的可回滚性,项目中90%以上的代码由AI生成,大幅提高开发效率
2. 基于 Axios + Cheerio实现了Bing、HackerNews、B 站等 8+搜索引擎的/爬虫采集,同时通过第三方API 对接Twitter高级搜索,经人工标注样本对比验证,信息覆盖面相比单一来源提升5倍以上
3. 通过OpenRouter接入Al大模型，设计了结构化分析Prompt,对采集内容进行真实性验证、相关性评分、重要性分级和智能摘要生成，经人工标注数据对比测试,AI过滤准确率达90%以上
4. 利用AI大模型实现查询扩展，将用户输入的关键词自动扩展为5～15个语义变体以提升搜索召回率，信息召回率提升300%以上;同时通过本地缓存机制避免重复调用,节省AI调用成本
5. 基于Socket.io实现了事件驱动的关键词订阅机制，当后台采集到新热点时实时推送给已订阅的客户端，实现毫秒级通知


## 专业技能
**开发技术**

- 掌握Java8~26新特性，熟悉集合框架、反射、动态代理等核心机制，能运用Hutool、Lombok等工具库提高开发效率
- 掌握SpringBoot3+MyBatis-Plus独立开发后端项目，熟悉SpringCloud微服务全家桶，能独立完成微服务项目的拆分治理
- 熟悉MySQL数据库设计和SQL调优，实践过分库分表、索引优化,能使用Druid进行SQL监控和慢查询分析
- 熟悉Redis缓存中间件，实践过Caffeine多级缓存架构、分布式锁、缓存雪崩/穿透解决方案、哨兵集群搭建
- 熟悉Docker容器化和Nginx反向代理部署，能编写Dockerfile 打包项目并通过Serverless平台快速上线

**AI应用开发**

- 熟悉Spring AI、LangChain4j等 Al 开发框架，独立开发过涉及RAG、工具调用、MCP、多 Agent 协作的企业级 AI 智能体应用
- 掌握Prompt工程和优化技巧，能基于PGvector向量数据库构建RAG知识库，实现文档ETL、向量检索和查询增强的完整流程
- 能利用 Cursor／Claude Code／GitHub Copilot 等 AI 编程工具开发全栈项目，掌握MCP Server 和 Agent Skills 的开发和发布
- 熟悉Vibe Coding、SDD、Harness Engineering 等多种 Al 编程模式，能利用 Spec-Kit、OpenSpec 等工具驱动 Al 完成大型项目
