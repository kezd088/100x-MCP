---
name: 100x-creative
description: 用 100x MCP 在 Codex、Claude Code、Claude 桌面端或 Antigravity 中生成或编辑图片、生成视频、生成音乐（歌曲、配乐）、配音（文字转语音、用原声念新台词、换声）。适用于用户指定 100x，或要使用 100x 的 GPT 2.5、Grok、Google Omni、Nano Banana、MiniMax H3、Suno、ElevenLabs、Fish Audio、HeyGen 型号时。
---

使用可用的 `100x_*` MCP 工具完成创作。工具名可能带安装命名空间前缀，按后缀识别。

使用场景是 Codex 桌面端、Claude Code、Claude 桌面端或 Antigravity 对话。插件安装后在新任务或新会话中加载。未连接时调用 `100x_connect`：`browser_opened: true` 表示已用系统浏览器打开授权页，不要再另开；`false` 表示没打开，请用户点链接。两种情况都用一句话请用户登录并点允许，附上 `verification_uri` 可点击链接备用和 `user_code` 供核对；不要代点授权按钮。随即调用 `100x_connection_status`，它会等用户允许，最多 25 秒；只有 `connected`、`denied`、`expired` 是结果，返回其他状态（`waiting`、`saving`、`save_error`、`offline`）时插件仍在后台继续，接着调用，不用等用户回话，收到 `connected` 告诉用户已连上再创作。凭据由插件在本机加密保存，不索取令牌、密码或厂商密钥到聊天。网络错误保留当前连接请求，先查状态；过期或拒绝后用户要求重连时再调用 `100x_connect`。

1. 每个会话首次使用时调用 `100x_list_models`。从返回的可用型号和 variants 选择匹配的模式、分辨率、比例和时长，不自行猜测规格。
2. 有参考素材时先上传，取得 `100x_asset_*` 编号。`text` 不含参考素材；`reference` 为参考创作；`first_frame` 为首帧；`first_last_frame` 为首尾帧。每种模式以模型目录为准。
3. 调用 `100x_quote`，返回当前账户的准确积分报价。用户已授权生成且给出预算时，在预算内直接提交；只要求报价时停在报价。缺少预算且费用未获授权时简短说明本次报价。
4. 调用 `100x_generate_image`、`100x_generate_video`、`100x_generate_music` 或 `100x_generate_speech`（按型号的 `category`：image、video、music、speech），传入报价编号和 `max_credits`。为每个创作意图生成一次 UUID 作为 `idempotency_key`。重试同一意图时复用原报价和原编号；不要为网络重试新建付费任务。用户要同一提示词出几张图、几段视频时，报价时填 `count`（默认 1），`credits` 是合计，提交后 `task_ids` 里每份一个任务号，分别用 `100x_get_task` 查；音乐 `count` 是生成几次，每次出 `outputs_per_run` 首。
5. 取得任务号就告诉用户已提交。按 `poll_after_ms` 查询 `100x_get_task`；状态未变时避免重复刷消息。成功后使用包内 `media.mjs download` 把 `outputs` 中的 100x 链接保存到当前任务的 `outputs/100x/` 下，文件名使用任务编号且不能覆盖现有文件。遵守宿主媒体政策；不允许为绕过展示限制而下载时，使用原生预览或返回 100x 链接。保存允许时，图片用 `![100x 图片](/实际绝对路径.png)` 显示；视频用宿主支持的本地媒体预览，否则提供可点击的绝对路径文件。不要把提交耗时说成成片耗时。

要生成音乐（歌曲、短视频配乐）时：选 `category` 为 `music` 的型号（如 `100x-suno-v6`），报价时 `mode` 用 `text`，不填画幅、分辨率和时长。歌曲描述写进 `prompt`，歌词自动写；用户给了歌词时填 `music.custom: true`，`prompt` 就是歌词（可用 `[Verse]`、`[Chorus]` 分段），歌名、曲风、不要的元素分别填 `music.title`、`music.style`、`music.negative_tags`；只要配乐填 `music.instrumental: true`，此时不填 `music.vocal_gender`。一次生成出 `outputs_per_run` 首，`100x_get_task` 的 `outputs` 里每首一个链接，用 `media.mjs download` 保存成音频文件。用户要按一首已有的歌翻唱、改编或「克隆」时：先看 `100x_list_models`，音乐型号的 variants 里有 `mode: reference` 的才能做；报价时 `mode` 填 `reference`，`references` 放一段音频的 `100x_asset_*`（本地歌曲先上传，之前生成的歌直接用它的 asset_id），`prompt` 写要改成什么样（换曲风、换乐器、改成纯音乐），其余 `music` 字段同上。没有这种 variant 时如实说明，可以用 `100x_transcribe` 听写原曲歌词，再按它的歌词和曲风描述生成新歌。

要配音（口播、旁白、念台词）时：选 `category` 为 `speech` 的型号（`100x-elevenlabs-multilingual-v2`、`100x-fish-audio-s2.1-pro`、`100x-heygen-starfish`），`prompt` 就是要念的文字，不填画幅、分辨率、时长和 `music`。先用 `100x_list_voices` 按型号查音色，把 `voice_id` 填进 `speech.voice_id`；语速、音量填 `speech.speed`、`speech.volume`，ElevenLabs 另收 `stability`、`similarity_boost`、`style`、`use_speaker_boost`，不收 `volume`。用户要用某个人的原声（如原片配音员）念新台词时：型号的 variants 里有 `mode: reference` 的才能做（ElevenLabs、Fish Audio 可以，HeyGen 不行）；报价时 `mode` 填 `reference`，`references` 放一段这个人说话的音频 `100x_asset_*`（本地文件先上传，原片可先上传视频再听写定位），不填 `speech.voice_id`；先确认用户有权使用这个声音。用户要保留一段录音的情绪、语速、停顿和重音、只换成另一个声音（换声、Voice Changer）时：型号的 variants 里有 `mode: voice_change` 的才能做（ElevenLabs）；报价时 `mode` 填 `voice_change`，不填 `prompt`，`references` 第一段放要换声的原声（MP3 或 WAV），要换成某个人的声音就把这个人的一段录音放第二段，否则填 `speech.voice_id`；按原声分钟数计价。用 `100x_generate_speech` 提交，完成后 `100x_get_task` 的 `outputs` 里是音频链接，用 `media.mjs download` 保存。

本地文件上传：读取 [素材操作说明](references/files.md)，使用包内脚本。不要把完整 base64 塞进对话。

用户要把一条现有广告换成自己的产品（改片）时：先用 `100x_rebuild_intake` 交视频链接或上传的视频，拿到 `video_id` 后按 `poll_after_ms` 调 `100x_rebuild_status`，直到解析完成；用 `100x_rebuild_products` 选产品，`ready` 为 false 的产品先让用户在 `page_url` 的改片页里标好产品图；`100x_rebuild_quote` 报价后，把积分告诉用户，用户同意了再用 `100x_rebuild_submit` 提交，`max_credits` 填用户同意的上限，重试复用原 `idempotency_key`。看片、挑版本、提修改意见都在改片页里做：把 `page_url` 或每段的 `review_url` 给用户，不在对话里代替用户审片。成片好了，`100x_rebuild_status` 会返回 1 小时内有效的 `download_url`。改片只对开通了改片的企业账户开放；返回 `100X_REBUILD_NOT_ENABLED` 时照原文告诉用户，不重试。

要听写台词、口播或歌词，或要模型连声音一起看懂一整条视频（镜头拆解、找产品段、写反推）时：先上传素材取得 `100x_asset_*`；超过 20 MB 的文件调 `100x_upload_url`，在终端执行它返回的 `command`（把 `<本地文件>` 换成文件的绝对路径），从回包取 `asset_id`。听写调 `100x_transcribe`，知道语言就填 `language`；看片调 `100x_watch_video`，`prompt` 写要它回答的事，要结构化结果时填 `response_schema`，镜头切得快、要逐镜拆解时 `frames_per_second` 填 4–10。两者都先报价：`max_credits` 填用户同意的上限，`100X_BUDGET_EXCEEDED` 的报错里有报价，告诉用户后再定；重试同一次提交复用原 `idempotency_key`。拿到 `task_id` 后按 `poll_after_ms` 调 `100x_get_task`，`succeeded` 时结果在 `result`：听写是 `text` 和逐句的 `segments`（每句带 `start_seconds`、`end_seconds` 和逐词 `words`），看片是 `answer`。时间是自动识别的，未经人工校对。

用户说「出 4 张」「来 3 条」这类同一提示词要几份时，走上面的单条流程，报价填 `count`，不要循环调用单条生成。几组不同的提示词、不同型号或裂变时，用 `100x_submit_batch` 整批提交：items 每条和 `100x_quote` 的参数相同，某条要几份就在那条填 `count`，整批合计最多 100 份；服务端逐条报价后整批提交；`max_credits` 填整批合计上限。这一批会出现在用户 100x 网页的任务区，把返回的 `tasks_url` 给用户打开查看进度和结果；需要在对话里汇报时用每条的 `task_id` 调 `100x_get_task`。重试同一批复用原 `idempotency_key`。

不在 100x 生成、而在本机或别的服务执行的生产任务，用户要在 100x 看到进度时，用 `100x_report_production` 回传状态和日志；结果只能是本连接上传的 `100x_asset_*`，不回传凭据和上游原文。

错误处理：`100X_BUDGET_EXCEEDED` 不提交；`100X_QUOTE_CHANGED` 重新报价；`submission_unknown` 使用原报价和原请求编号重试；失败状态停止轮询，保留任务号。只为明确可重试的连接失败重试一次；仍失败就报告任务号和状态。正式失败后的再生成是新付费意图，沿用用户预算边界。

工具不可用时明确报告未连接 100x，不改用别的生成服务。回复保留 100x 型号、任务号、积分和结果链接，不猜测内部执行细节。
