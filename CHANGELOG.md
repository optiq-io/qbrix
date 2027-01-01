# Changelog

## [0.6.0](https://github.com/optiq-io/qbrix/compare/v0.5.0...v0.6.0) (2027-01-01)


### ⚠ BREAKING CHANGES

* **proxy:** on 422 `detail` is now a string, and the failed fields are in `context.errors`.

### Features

* **proxy:** give invalid requests the same coded error envelope as every other error ([#297](https://github.com/optiq-io/qbrix/issues/297)) ([bf06315](https://github.com/optiq-io/qbrix/commit/bf06315a1ad5e43f715ecba1f85d0b57cf538e76))
* **runtime:** measure how long selects take inside qbrix ([#295](https://github.com/optiq-io/qbrix/issues/295)) ([d3c8c57](https://github.com/optiq-io/qbrix/commit/d3c8c570417d749df77fd8d662ce8e12b56ffedc))


### Bug Fixes

* **proxy:** read an ended cycle's results with the metric it ran on ([#300](https://github.com/optiq-io/qbrix/issues/300)) ([3036f87](https://github.com/optiq-io/qbrix/commit/3036f87bc5ad0cfd737de8967e315e77a94189eb))


### Performance Improvements

* **proxy:** serve on uvloop, keep idle connections longer and raise the chart's cpu limit ([#299](https://github.com/optiq-io/qbrix/issues/299)) ([32c7f6e](https://github.com/optiq-io/qbrix/commit/32c7f6e8c03a1fa2679f8eac9725e3b35cbdfd9e))

## [0.5.0](https://github.com/optiq-io/qbrix/compare/v0.4.0...v0.5.0) (2026-12-24)


### ⚠ BREAKING CHANGES

* **deploy:** upgrading a helm install turns both passwords on. argo cd and flux users must name the secrets first.

### Features

* **store:** connect to managed postgres, redis and clickhouse over tls ([#270](https://github.com/optiq-io/qbrix/issues/270)) ([2ba4dfc](https://github.com/optiq-io/qbrix/commit/2ba4dfc8eab345b142c66ca6ed78c10c4b679b21))


### Bug Fixes

* **auth:** make sign-up and email verification give nothing away ([#280](https://github.com/optiq-io/qbrix/issues/280)) ([12c18fc](https://github.com/optiq-io/qbrix/commit/12c18fc455979be9d430f4b2cd14af3dc871cf0a))
* **compose:** reuse connections from the gateway to the proxy ([#273](https://github.com/optiq-io/qbrix/issues/273)) ([6e6721a](https://github.com/optiq-io/qbrix/commit/6e6721a18945ff8c424608e949f79972781d6bb7))
* **deploy:** give the bundled redis and clickhouse passwords ([#283](https://github.com/optiq-io/qbrix/issues/283)) ([9e4f21a](https://github.com/optiq-io/qbrix/commit/9e4f21a4681b6642ec85ad62ecf03e1b2db4c845))
* **helm:** keep the generated proxy secrets when the release is uninstalled ([#278](https://github.com/optiq-io/qbrix/issues/278)) ([fb5d55a](https://github.com/optiq-io/qbrix/commit/fb5d55ae4caf528ee4bace1d9cfe7956684a2515))
* **proxy:** cap how many options a loop takes and how large each config is ([#279](https://github.com/optiq-io/qbrix/issues/279)) ([01cde20](https://github.com/optiq-io/qbrix/commit/01cde20d2e9063829c46ec4ad43de3407c390468))
* **proxy:** keep a registered oauth client from taking over another ([#277](https://github.com/optiq-io/qbrix/issues/277)) ([0008305](https://github.com/optiq-io/qbrix/commit/00083059f3d932786d39648c9be8168ab40ff2a9))
* **proxy:** refuse private addresses carried inside ipv6 ones ([#274](https://github.com/optiq-io/qbrix/issues/274)) ([dea4ee5](https://github.com/optiq-io/qbrix/commit/dea4ee5d4bbbdae5e3b85414e1123130eba876b9))
* **proxy:** stop writing sign-in links to the log when no email is set up ([#276](https://github.com/optiq-io/qbrix/issues/276)) ([7c91a54](https://github.com/optiq-io/qbrix/commit/7c91a54eeeff14a62bd065e753d1ec466be7966b))
* **webhook:** refuse webhooks pointed at qbrix's own stores ([#281](https://github.com/optiq-io/qbrix/issues/281)) ([b8b5b7c](https://github.com/optiq-io/qbrix/commit/b8b5b7cb517c25f0d743f2203383b3b9fc498f68))
* **web:** move vite to 8.3.8 to close a critical advisory ([#284](https://github.com/optiq-io/qbrix/issues/284)) ([82cdfd8](https://github.com/optiq-io/qbrix/commit/82cdfd8144aacd546400a776e5524b467bde9c7c))

## [0.4.0](https://github.com/optiq-io/qbrix/compare/v0.3.0...v0.4.0) (2026-12-18)


### Features

* **brand:** add the x header, linkedin covers, a large avatar and a wide lockup ([#248](https://github.com/optiq-io/qbrix/issues/248)) ([80b01f3](https://github.com/optiq-io/qbrix/commit/80b01f32b6efa010457c70be8d70652ebf6ac654))
* **brand:** replace the lime brick with the orb mark ([#247](https://github.com/optiq-io/qbrix/issues/247)) ([64a473d](https://github.com/optiq-io/qbrix/commit/64a473d0af43d6b11c4b5b62ef708be17dbdf2a7))
* **console:** bring the orb into the console ([#258](https://github.com/optiq-io/qbrix/issues/258)) ([a43214f](https://github.com/optiq-io/qbrix/commit/a43214ff44f0402eef6e93351b82756e22fd6fc4))
* **github:** point the workspace's app at a new public address ([#260](https://github.com/optiq-io/qbrix/issues/260)) ([ab3a522](https://github.com/optiq-io/qbrix/commit/ab3a52296a50f3c47d7976b124059d72df3aa066))
* **mcp:** serve a loop, a metric and the docs as resources a client can attach ([#259](https://github.com/optiq-io/qbrix/issues/259)) ([6fa4e3c](https://github.com/optiq-io/qbrix/commit/6fa4e3cf843159d0fb91e24aa9223f73f977fd20))


### Bug Fixes

* **auth:** revoke refresh tokens on sign out, password change and reset, and deactivation ([#265](https://github.com/optiq-io/qbrix/issues/265)) ([5faa9c5](https://github.com/optiq-io/qbrix/commit/5faa9c55f6888e8252b5477bb07294867017d208))
* **helm:** route the oauth well-known paths so current ingress-nginx accepts them ([#269](https://github.com/optiq-io/qbrix/issues/269)) ([dee24c8](https://github.com/optiq-io/qbrix/commit/dee24c842c2606b527b3bae3d0065234ae0a2116))
* **proxy:** accept email addresses on .local, .home.arpa and .test domains, and refuse the rest in plain words ([#243](https://github.com/optiq-io/qbrix/issues/243)) ([906379f](https://github.com/optiq-io/qbrix/commit/906379f1831d7d3a54d96477e1fc6325f5af9140))
* **proxy:** bound context properties on select so one key cannot fill the shared redis ([#262](https://github.com/optiq-io/qbrix/issues/262)) ([f43fa7c](https://github.com/optiq-io/qbrix/commit/f43fa7c1ea166fa33c64714fc94390bdc2fc1a6f))
* **trace:** start before ClickHouse answers instead of crash-looping ([#242](https://github.com/optiq-io/qbrix/issues/242)) ([1bc85cc](https://github.com/optiq-io/qbrix/commit/1bc85ccfae3e7750ae203d1d2cf3348fb07c9ecd))

## [0.3.0](https://github.com/optiq-io/qbrix/compare/v0.2.0...v0.3.0) (2026-12-16)


### ⚠ BREAKING CHANGES

* **proxy:** remove per-user API keys and the gRPC auth service ([#209](https://github.com/optiq-io/qbrix/issues/209))
* **proxy:** remove the next switch and serve loops as qbrix ([#206](https://github.com/optiq-io/qbrix/issues/206))
* **console:** remove today's console and serve loops at the root ([#205](https://github.com/optiq-io/qbrix/issues/205))
* **next:** the /api/v1/pools, /experiments, /gates, /agent, /policies, /insight and /event routes and the qbrix.proxy.ProxyService RPCs are gone, and their tables are dropped. Use loops, select, outcome and track.
* PROXY_ANALYTICS_ENABLED, ANALYTICS_ENABLED, QBRIX_ANALYTICS_ENABLED, the compose "analytics" profile, the bin/selfhost-init --analytics flag and the chart's global.analytics.enabled are gone. The proxy needs PROXY_CLICKHOUSE_HOST (Compose and the chart set it). A chart install with infrastructure.clickhouse.enabled=false must set global.clickhouse.host, and an install that ran without analytics gains a ClickHouse StatefulSet with a 20Gi volume on upgrade.

### Features

* **console:** add the next console's four-part header ([#91](https://github.com/optiq-io/qbrix/issues/91)) ([6e84611](https://github.com/optiq-io/qbrix/commit/6e846114d85f202cc7c43ac48d450dcf94bc7fc7))
* **console:** add the next console's shell under /next, behind a build flag ([#86](https://github.com/optiq-io/qbrix/issues/86)) ([95900fc](https://github.com/optiq-io/qbrix/commit/95900fc2d06316ca34a3ce49ec67872ebad55716))
* **console:** add the next console's tokens, light and dark, beside today's ([#81](https://github.com/optiq-io/qbrix/issues/81)) ([a958879](https://github.com/optiq-io/qbrix/commit/a958879c7a5e77337c3aa861f17451e8e884b791))
* **console:** add the next loop page with its live and first-run overview ([#106](https://github.com/optiq-io/qbrix/issues/106)) ([f140587](https://github.com/optiq-io/qbrix/commit/f140587fa4bb5f46d7f74ef2ea5615c06538a853))
* **console:** build the home page in full, with the what-happened feed and the set up card ([#219](https://github.com/optiq-io/qbrix/issues/219)) ([4edbd59](https://github.com/optiq-io/qbrix/commit/4edbd595a00381107794b9d8d8fa87215d39379c))
* **console:** connect your client from a page that opens the connection once it signs in ([#218](https://github.com/optiq-io/qbrix/issues/218)) ([f69bdda](https://github.com/optiq-io/qbrix/commit/f69bdda7a77ce56cb779515934a12c9473867ef2))
* **console:** create a draft loop by hand from the next console ([#110](https://github.com/optiq-io/qbrix/issues/110)) ([b7ec355](https://github.com/optiq-io/qbrix/commit/b7ec3557fdb5f808907e836e05f52750f556e2c6))
* **console:** delete a draft loop from its page, behind the next switch ([#115](https://github.com/optiq-io/qbrix/issues/115)) ([0d16da1](https://github.com/optiq-io/qbrix/commit/0d16da15c14d98e509b716b661e6d7d7033d5ad6))
* **console:** draw the sidebar's icons from qbrix's own set, filled when selected ([#235](https://github.com/optiq-io/qbrix/issues/235)) ([d343d6e](https://github.com/optiq-io/qbrix/commit/d343d6e114e22cbbd23feaf1e8498e591a10041b))
* **console:** drop the prompts to copy about what's happening ([#221](https://github.com/optiq-io/qbrix/issues/221)) ([8ba09d9](https://github.com/optiq-io/qbrix/commit/8ba09d98e65f1421c8806b977f71493f741b0206))
* **console:** list every loop on the next console's home ([#109](https://github.com/optiq-io/qbrix/issues/109)) ([0b18658](https://github.com/optiq-io/qbrix/commit/0b186588b7b23f4dc84169cb152f9e137a5f33e0))
* **console:** list the workspace's metrics on the next console, and create one beside the list ([#114](https://github.com/optiq-io/qbrix/issues/114)) ([f88f5dc](https://github.com/optiq-io/qbrix/commit/f88f5dc2cde8a21536a711c8242ec0fced521c1c))
* **console:** open the workspace and your menus from the sidebar's two ends, and split settings into you and the workspace, behind the next switch ([#116](https://github.com/optiq-io/qbrix/issues/116)) ([63ac8dd](https://github.com/optiq-io/qbrix/commit/63ac8dd8dcba9d2b772f7a53af2821e104370a38))
* **console:** pin loops and metrics per person in the next console ([#92](https://github.com/optiq-io/qbrix/issues/92)) ([d4092fd](https://github.com/optiq-io/qbrix/commit/d4092fd143c3b7e5932e11b6cbaeaeb3d90568d5))
* **console:** rebuild the signed-out pages in the console's look, and name its component set @qbrix/ui/components ([#226](https://github.com/optiq-io/qbrix/issues/226)) ([2adb37f](https://github.com/optiq-io/qbrix/commit/2adb37f28d19f9b56ed9af6d66cd9c92ead315e2))
* **console:** remove the event log placeholder from the next console ([#113](https://github.com/optiq-io/qbrix/issues/113)) ([0d908b5](https://github.com/optiq-io/qbrix/commit/0d908b5e269f7817065306fc7943e15fc53a64f4))
* **console:** remove today's console and serve loops at the root ([#205](https://github.com/optiq-io/qbrix/issues/205)) ([6a132ff](https://github.com/optiq-io/qbrix/commit/6a132ffaaba7dc1726ab8a976425ec2441bcc92e))
* **console:** search loops, metrics and settings from the palette, and start a loop's actions from it ([#222](https://github.com/optiq-io/qbrix/issues/222)) ([96f50f5](https://github.com/optiq-io/qbrix/commit/96f50f58a66ca21a1b199bb6d6467f0834f156fe))
* **console:** serve the connection approval page at /authorize, so a client can finish signing in ([#84](https://github.com/optiq-io/qbrix/issues/84)) ([97c3889](https://github.com/optiq-io/qbrix/commit/97c388946274231ea6e68e37cdcc4b4807d8e516))
* **console:** show a draft loop's overview and launch it from the next console ([#107](https://github.com/optiq-io/qbrix/issues/107)) ([92245d0](https://github.com/optiq-io/qbrix/commit/92245d0feedb216ba9823949e3bcdd601fd0c87e))
* **console:** show a loop paused by qbrix on its overview and resume it from the next console ([#108](https://github.com/optiq-io/qbrix/issues/108)) ([1b4e7da](https://github.com/optiq-io/qbrix/commit/1b4e7dae368e296c428b1b297a55c25663796b49))
* **console:** show every change in the workspace on the next console's Changes page, with undo in place ([#111](https://github.com/optiq-io/qbrix/issues/111)) ([1635310](https://github.com/optiq-io/qbrix/commit/1635310c7a397d9391855e1ef1a7b4e5143ef989))
* **core:** add a Beta Thompson sampling policy that learns from the whole score ([#55](https://github.com/optiq-io/qbrix/issues/55)) ([37ac54b](https://github.com/optiq-io/qbrix/commit/37ac54b23d61dadeeae308aff591dc73c0215cbc))
* **core:** add the Spinoza, Leibniz and Buridan engines, named and versioned ([#56](https://github.com/optiq-io/qbrix/issues/56)) ([503ff83](https://github.com/optiq-io/qbrix/commit/503ff83e554d0e9f699c3c303d6c3334d9837274))
* **core:** add Thompson sampling policies that learn the spread of outcomes ([#54](https://github.com/optiq-io/qbrix/issues/54)) ([e00a3b3](https://github.com/optiq-io/qbrix/commit/e00a3b331274436770e672401432322e9f602aa4))
* **cortex:** count every outcome by how it ended, learned or not and why ([#58](https://github.com/optiq-io/qbrix/issues/58)) ([373b428](https://github.com/optiq-io/qbrix/commit/373b42839d788f89004ead53450efaea6ecb47a4))
* **cortex:** learn each outcome once, with params, count and ack in one transaction ([#47](https://github.com/optiq-io/qbrix/issues/47)) ([4f35e37](https://github.com/optiq-io/qbrix/commit/4f35e3704eb0fef7c0c7b0d57d6b44b845267848))
* **cortex:** seal decisions from the ledger by their window and learn from sealed decisions only ([#66](https://github.com/optiq-io/qbrix/issues/66)) ([8e7e2b6](https://github.com/optiq-io/qbrix/commit/8e7e2b65ee905485d16187ed4c77c6ddd7af15b8))
* **loadtest:** drive loops instead of experiments, and report whether learning kept up ([#215](https://github.com/optiq-io/qbrix/issues/215)) ([ec560b8](https://github.com/optiq-io/qbrix/commit/ec560b83c40f30f6d098b1767b8182b6cfeed05e))
* **next:** a metric's page: its versions, outcome health, how outcomes arrive, changing its window or semantic, and deleting it ([#189](https://github.com/optiq-io/qbrix/issues/189)) ([c0830a9](https://github.com/optiq-io/qbrix/commit/c0830a986517baf190cdff4e0557af435fdcac1c))
* **next:** add notes to a loop's history, and read it over mcp with loop_history and note_add ([#123](https://github.com/optiq-io/qbrix/issues/123)) ([80136bf](https://github.com/optiq-io/qbrix/commit/80136bfa4f6dbcf0f53b22132fed23eda8d83f29))
* **next:** approve a change on a phone: the inbox, the change page with its bottom bar, the decline sheet and the answered result ([#182](https://github.com/optiq-io/qbrix/issues/182)) ([927df5f](https://github.com/optiq-io/qbrix/commit/927df5f3f8b4f3b02c2e5db02a3c581cc5d983d1))
* **next:** ask the person in their chat when a change asks first, and apply or decline it with their answer ([#129](https://github.com/optiq-io/qbrix/issues/129)) ([10f6605](https://github.com/optiq-io/qbrix/commit/10f66053d05a0770895580ef4484383909146289))
* **next:** build Settings · Alerts for the workspace webhook ([#193](https://github.com/optiq-io/qbrix/issues/193)) ([dcc0700](https://github.com/optiq-io/qbrix/commit/dcc07000cbf777aa82923ad2b3a5a381a77680c8))
* **next:** build Settings · GitHub to connect, list and disconnect the workspace's app ([#195](https://github.com/optiq-io/qbrix/issues/195)) ([9b7ffe9](https://github.com/optiq-io/qbrix/commit/9b7ffe969364bc886c7b20a9f485b9bd2e0b54d8))
* **next:** build Settings · Keys for the workspace's keys ([#194](https://github.com/optiq-io/qbrix/issues/194)) ([2930ca9](https://github.com/optiq-io/qbrix/commit/2930ca9da462b35394c1b0ad39a68b317113958b))
* **next:** build Settings · Profile, General and Members ([#204](https://github.com/optiq-io/qbrix/issues/204)) ([b5ce5e9](https://github.com/optiq-io/qbrix/commit/b5ce5e9966cc728bc7aeb109dc337a852eb23684))
* **next:** build the inbox: what needs your decision, alerts with resume, your connections' changes with undo, and a count in the nav ([#177](https://github.com/optiq-io/qbrix/issues/177)) ([a8300ea](https://github.com/optiq-io/qbrix/commit/a8300eace5176f1dc4c27ecafa25bdff2d0f337d))
* **next:** change a metric's window or semantic as versions, and delete a metric no loop has used ([#143](https://github.com/optiq-io/qbrix/issues/143)) ([b61041d](https://github.com/optiq-io/qbrix/commit/b61041df17fcdb445cf1b4164b3ed16906503630))
* **next:** choose or pin a loop's engine anywhere, list engines, and move running cycles to their engine's latest minor ([#136](https://github.com/optiq-io/qbrix/issues/136)) ([20412b5](https://github.com/optiq-io/qbrix/commit/20412b57bb9decc1310b3e0a62f4a2f327f30fee))
* **next:** commit a loop to one option and reopen it, over http and mcp ([#118](https://github.com/optiq-io/qbrix/issues/118)) ([6637a7b](https://github.com/optiq-io/qbrix/commit/6637a7b42d122e575c7af065b55ed5ae12685730))
* **next:** commit, reopen, pause and retire a loop from its page ([#171](https://github.com/optiq-io/qbrix/issues/171)) ([c91bd3c](https://github.com/optiq-io/qbrix/commit/c91bd3cd9721d055b48fc5191cceeee5646165f0))
* **next:** connect a workspace's own read-only GitHub App in one step, and say when GitHub can't reach the install ([#150](https://github.com/optiq-io/qbrix/issues/150)) ([39c99c8](https://github.com/optiq-io/qbrix/commit/39c99c875040a46968c56c534a5099f376ffdabe))
* **next:** count outcomes matched by unit in how a metric's outcomes arrive ([#191](https://github.com/optiq-io/qbrix/issues/191)) ([ba8faa1](https://github.com/optiq-io/qbrix/commit/ba8faa1e152eeb6c12f6b1d30ef6c9ff7bcd1161))
* **next:** credit a track event sent with only a unit to the unit's latest open decision in each loop ([#148](https://github.com/optiq-io/qbrix/issues/148)) ([1ac61a7](https://github.com/optiq-io/qbrix/commit/1ac61a724df2d9fe3168492519c0dd7273fce9ec))
* **next:** declare a loop's context and choose or pin its engine, on the Brief tab and in the create form ([#174](https://github.com/optiq-io/qbrix/issues/174)) ([e6a576f](https://github.com/optiq-io/qbrix/commit/e6a576f7448d03c59a737a7d26aa1ac53326b063))
* **next:** declare which context properties a loop's engine learns from, with context.update, and learn from them on select ([#131](https://github.com/optiq-io/qbrix/issues/131)) ([71f759f](https://github.com/optiq-io/qbrix/commit/71f759f37bf16000a4ba85ef32ef50a8eaec7e39))
* **next:** edit a loop's brief on its Brief tab, with one staged bar that applies edits from every tab together ([#172](https://github.com/optiq-io/qbrix/issues/172)) ([be2f13f](https://github.com/optiq-io/qbrix/commit/be2f13fba6636e99106e6d49d0b57fa57afe186e))
* **next:** edit a loop's brief with brief.update, and apply staged edits together in one transaction ([#133](https://github.com/optiq-io/qbrix/issues/133)) ([580c987](https://github.com/optiq-io/qbrix/commit/580c987e670525d42f36763786f3d5a04093f0f1))
* **next:** edit a loop's delivery on its Delivery tab: schedule, audience, rollout and fallback, staged ([#173](https://github.com/optiq-io/qbrix/issues/173)) ([48f3770](https://github.com/optiq-io/qbrix/commit/48f37701fe558aabfdd49e9d42c08a949d0ca3ba))
* **next:** give a loop its delivery, who it decides for, enforced by select and changed with delivery_update ([#130](https://github.com/optiq-io/qbrix/issues/130)) ([1f8e983](https://github.com/optiq-io/qbrix/commit/1f8e98301a934578d8587afe8a6474672f9b591a))
* **next:** give agents lift as a percentage in structured results, and stop calling a member's change one made in the console ([#162](https://github.com/optiq-io/qbrix/issues/162)) ([d4cbf84](https://github.com/optiq-io/qbrix/commit/d4cbf8497018dfceccbf5423222cc50a406ab1bd))
* **next:** give each connection a level per kind of change, set by its person ([#124](https://github.com/optiq-io/qbrix/issues/124)) ([e088186](https://github.com/optiq-io/qbrix/commit/e08818611d7088826dd3f8e3b7295c8cbb6b59ea))
* **next:** hold a connection's change that asks first as waiting, and apply or decline it when its person answers ([#125](https://github.com/optiq-io/qbrix/issues/125)) ([f68fba4](https://github.com/optiq-io/qbrix/commit/f68fba43d76cb24b1c474b3ad5358ff5db273337))
* **next:** keep the workspace webhook as a setting admins manage, with a signing secret shown once, a test send and the last 5 deliveries ([#142](https://github.com/optiq-io/qbrix/issues/142)) ([9587dac](https://github.com/optiq-io/qbrix/commit/9587dac041f9dbda372d9e205de13a72226711e8))
* **next:** let admins create, rename, rotate and revoke the workspace's keys, refused on every replica at once ([#164](https://github.com/optiq-io/qbrix/issues/164)) ([2f55a51](https://github.com/optiq-io/qbrix/commit/2f55a51e4e5f92d697b556dd4ba79991ac037d1c))
* **next:** make keys the workspace's, per app and environment, reaching only select, outcome and track ([#163](https://github.com/optiq-io/qbrix/issues/163)) ([121e622](https://github.com/optiq-io/qbrix/commit/121e622934ca6354ac52b85c07601c901e85a37c))
* **next:** open a change at its own address, and approve or decline it there ([#176](https://github.com/optiq-io/qbrix/issues/176)) ([9ec9a63](https://github.com/optiq-io/qbrix/commit/9ec9a63ed327298bce7620c9be35af02ea10afd1))
* **next:** pause a loop by hand, from live or committed, over http and mcp ([#121](https://github.com/optiq-io/qbrix/issues/121)) ([9a9ae36](https://github.com/optiq-io/qbrix/commit/9a9ae3626363cab98624ee4ff2d1a3afba6aec23))
* **next:** preview what a request gets from a loop, from a Preview button on its page ([#175](https://github.com/optiq-io/qbrix/issues/175)) ([ae6ca3a](https://github.com/optiq-io/qbrix/commit/ae6ca3aa93fafad353603cf679d94209b9ca2ce9))
* **next:** preview what select would return for a context, over HTTP and as loop_preview, recording nothing ([#135](https://github.com/optiq-io/qbrix/issues/135)) ([32b1481](https://github.com/optiq-io/qbrix/commit/32b148135c5c239e2b0b2506306ac799388cd734))
* **next:** read one change with change_get and rename a loop with loop_rename, over mcp ([#126](https://github.com/optiq-io/qbrix/issues/126)) ([dd46fe6](https://github.com/optiq-io/qbrix/commit/dd46fe66f66d9d4854d5ab3e0359dc4daed0c5e0))
* **next:** read the workspace's week in one call, with workspace_summary over mcp and GET /api/v1/summary ([#127](https://github.com/optiq-io/qbrix/issues/127)) ([176d647](https://github.com/optiq-io/qbrix/commit/176d647465976965d9f3e43e028876bca858c695))
* **next:** record pull requests and commits that mention a loop in its history ([#152](https://github.com/optiq-io/qbrix/issues/152)) ([318ee76](https://github.com/optiq-io/qbrix/commit/318ee76e7ddd8cbb39b81c160121e9ecd1db2aec))
* **next:** remove today's pools, experiments, gates and agent API from the server ([#168](https://github.com/optiq-io/qbrix/issues/168)) ([c71f808](https://github.com/optiq-io/qbrix/commit/c71f80872df98dbd9471090e054eb2dea47851b6))
* **next:** retire a loop when its choice leaves the product, over http and mcp ([#120](https://github.com/optiq-io/qbrix/issues/120)) ([04b6a5f](https://github.com/optiq-io/qbrix/commit/04b6a5fb7c157edf442fcb785a7d4a09aa2a167c))
* **next:** say when calls move after commit, reopen and retire, as pause and resume do ([#178](https://github.com/optiq-io/qbrix/issues/178)) ([e6e30bf](https://github.com/optiq-io/qbrix/commit/e6e30bf1a999139c07eb4ec98d9a8b0087a59db5))
* **next:** say which metric a decision is for and how long it waits, so a browser can remember it ([#147](https://github.com/optiq-io/qbrix/issues/147)) ([0843dec](https://github.com/optiq-io/qbrix/commit/0843dec526bc650c7d16f17615d7e1410f97e9ef))
* **next:** seed a fresh install for story G's agent scenarios ([#160](https://github.com/optiq-io/qbrix/issues/160)) ([b3e116e](https://github.com/optiq-io/qbrix/commit/b3e116e643136696e6c17bbfd3667dc19925e33e))
* **next:** send each alert and its recovery to the workspace webhook as one signed message per minute, retried for a day ([#151](https://github.com/optiq-io/qbrix/issues/151)) ([8b2621f](https://github.com/optiq-io/qbrix/commit/8b2621f375cf8fbe2ceaeea6e11dae56e23fe32f))
* **next:** serve a loop's wiring with track and its decisions, pinned to exact SDK versions ([#199](https://github.com/optiq-io/qbrix/issues/199)) ([fdee2c2](https://github.com/optiq-io/qbrix/commit/fdee2c28c64245392e7184f9b615eac0d39adcee))
* **next:** serve a person's inbox from one read, with GET /api/v1/inbox and its count ([#128](https://github.com/optiq-io/qbrix/issues/128)) ([c6d85d2](https://github.com/optiq-io/qbrix/commit/c6d85d2044aaf520078effa030342976ca65409a))
* **next:** serve each metric's outcome health and how its outcomes arrive across the window ([#145](https://github.com/optiq-io/qbrix/issues/145)) ([6aeff3e](https://github.com/optiq-io/qbrix/commit/6aeff3eaa865c1a757331d19dcf9b67a0e6c6594))
* **next:** set a connection's levels and revoke it in settings, with admins seeing everyone's, and show the starting levels on the consent screen ([#179](https://github.com/optiq-io/qbrix/issues/179)) ([e7b2dc7](https://github.com/optiq-io/qbrix/commit/e7b2dc79c86688761db3f10d6757cdd55ccdbef7))
* **next:** ship the install's docs in the proxy image and search them with docs_search ([#157](https://github.com/optiq-io/qbrix/issues/157)) ([b7cee7d](https://github.com/optiq-io/qbrix/commit/b7cee7daeba73af054511d4cb1bb10c73c97fa7b))
* **next:** show a loop's cycles on its Cycles tab, and start or reset a cycle from the console ([#169](https://github.com/optiq-io/qbrix/issues/169)) ([4603d50](https://github.com/optiq-io/qbrix/commit/4603d50251fdd5303582ac0c291702b292c5aacb))
* **next:** show a loop's whole history on its History tab, with filters, notes and undo ([#170](https://github.com/optiq-io/qbrix/issues/170)) ([e846462](https://github.com/optiq-io/qbrix/commit/e84646297533812f21a313723ec93c4204761ffd))
* **next:** show pull requests and commits in a loop's history, and "Launch it?" in the inbox and on the draft ([#196](https://github.com/optiq-io/qbrix/issues/196)) ([e730e1e](https://github.com/optiq-io/qbrix/commit/e730e1e473defd8fae81734d25c97ea89a7eae63))
* **next:** show warnings and their recovery across the console ([#192](https://github.com/optiq-io/qbrix/issues/192)) ([6f490b8](https://github.com/optiq-io/qbrix/commit/6f490b8545dd741863c2bd471fef6b6f4618f9fb))
* **next:** show what a levels change moved, and show a renewing connection the levels it keeps ([#180](https://github.com/optiq-io/qbrix/issues/180)) ([14f3b6b](https://github.com/optiq-io/qbrix/commit/14f3b6b4bb24a84263159fe3a2e8a5194403ac08))
* **next:** show what needs a look, and what recovered, in the inbox, the loops list, the summary and over MCP ([#138](https://github.com/optiq-io/qbrix/issues/138)) ([b6cd525](https://github.com/optiq-io/qbrix/commit/b6cd525203f0ab3f1382f29100687ea472b3c68e))
* **next:** shrink a decision's request_id to about 115 characters and carry its metric ([#146](https://github.com/optiq-io/qbrix/issues/146)) ([7b6b746](https://github.com/optiq-io/qbrix/commit/7b6b7464b384c5002b92e530dad9badd1395f21d))
* **next:** start a new cycle or reset one, over http and mcp ([#122](https://github.com/optiq-io/qbrix/issues/122)) ([5877c1b](https://github.com/optiq-io/qbrix/commit/5877c1b286af1c132f16300d0e8341d06e1f6fb1))
* **next:** start next fresh: hide today's experiments, pools and gates from next and refuse writes to them ([#167](https://github.com/optiq-io/qbrix/issues/167)) ([dc58ac0](https://github.com/optiq-io/qbrix/commit/dc58ac0fdd903cc48d49bbc1a2a6d36b45dbee60))
* **next:** suggest launching a draft once a pull request mentioning it merges, and tell agents how to mention a loop ([#153](https://github.com/optiq-io/qbrix/issues/153)) ([953e87c](https://github.com/optiq-io/qbrix/commit/953e87c0e59f30a1412dd043c79e898e98d834d7))
* **next:** switch a running loop between following its engine's major and staying on a minor, keeping what it learned ([#141](https://github.com/optiq-io/qbrix/issues/141)) ([b602437](https://github.com/optiq-io/qbrix/commit/b602437ef1be82c3c2216767cc611ac12ec144ad))
* **next:** tell agents that a change shows in a loop's share only once outcomes seal, and to propose an alternative rather than make it ([#161](https://github.com/optiq-io/qbrix/issues/161)) ([fee4fcf](https://github.com/optiq-io/qbrix/commit/fee4fcfe4cd6c15986d827c37dfe1e9992fb73d8))
* **next:** tell agents to give console links, report the period's warnings and undos, and state only what a tool returned ([#200](https://github.com/optiq-io/qbrix/issues/200)) ([d0072ad](https://github.com/optiq-io/qbrix/commit/d0072ad30eeefa1427d46df13c5c3626871dacee))
* **next:** tell MCP clients how qbrix works and serve the prompts start-loop, explain-loop and weekly-review ([#158](https://github.com/optiq-io/qbrix/issues/158)) ([61cbf76](https://github.com/optiq-io/qbrix/commit/61cbf76fae565479b72027dc5ee13a67b0855e94))
* **next:** the metrics list as living rows, and a Wire block with both outcome and track ([#190](https://github.com/optiq-io/qbrix/issues/190)) ([3dd110e](https://github.com/optiq-io/qbrix/commit/3dd110e9ab61ed3d72a7863b9c8a69b7df16b251))
* **next:** track events for a metric, crediting the decisions they carry, one at a time or in batches ([#140](https://github.com/optiq-io/qbrix/issues/140)) ([0049031](https://github.com/optiq-io/qbrix/commit/0049031646b249540c41c8126cc4fe47f11bb5d0))
* **next:** warn when a deciding loop's select calls stop arriving, and when they come back ([#139](https://github.com/optiq-io/qbrix/issues/139)) ([5b55239](https://github.com/optiq-io/qbrix/commit/5b552390e87d2a5ac48dff7192d0aabf2f3734fb))
* **next:** warn when a loop's outcomes stop or can't be learned from, and keep every alert in one record ([#137](https://github.com/optiq-io/qbrix/issues/137)) ([92408fd](https://github.com/optiq-io/qbrix/commit/92408fda9e14ba64bb3f52cfba31a230ef392827))
* **proxy,console:** let an admin make a one-time password reset link on an install that sends no email ([#225](https://github.com/optiq-io/qbrix/issues/225)) ([3bdb1db](https://github.com/optiq-io/qbrix/commit/3bdb1db105063b45000b42e47aa9b650bbf1dffc))
* **proxy:** accept outcome(request_id, value) as a metric event for one decision, behind the next switch ([#65](https://github.com/optiq-io/qbrix/issues/65)) ([182887a](https://github.com/optiq-io/qbrix/commit/182887adfeead0f703395ecdc1295ab649e5b561))
* **proxy:** add agents as an actor, owned by one member, with their changes recorded under both names ([#228](https://github.com/optiq-io/qbrix/issues/228)) ([5284456](https://github.com/optiq-io/qbrix/commit/528445671132cb3b9c707a2fff368c6697a2fe8a))
* **proxy:** add loops, options and cycles, created, launched and renamed as changes, behind the next switch ([#62](https://github.com/optiq-io/qbrix/issues/62)) ([fd2e8f8](https://github.com/optiq-io/qbrix/commit/fd2e8f8679879080e5d65a4f7ff9c31fa390007a))
* **proxy:** add metrics with a semantic, type, window and versions, behind the next switch ([#61](https://github.com/optiq-io/qbrix/issues/61)) ([5671ad3](https://github.com/optiq-io/qbrix/commit/5671ad363491c11f1296d98b6514d4d55895bc83))
* **proxy:** add the next switch, off by default ([#45](https://github.com/optiq-io/qbrix/issues/45)) ([069b24b](https://github.com/optiq-io/qbrix/commit/069b24b378ab31a714e21408acfacff546f5745b))
* **proxy:** count every select call by outcome, and answer an unknown experiment with 404 ([#57](https://github.com/optiq-io/qbrix/issues/57)) ([6121484](https://github.com/optiq-io/qbrix/commit/61214846be1d1d0045a69c0a75ffb39e0e59682f))
* **proxy:** count the workspace's changes this week, behind the next switch ([#102](https://github.com/optiq-io/qbrix/issues/102)) ([9b491bb](https://github.com/optiq-io/qbrix/commit/9b491bbeae9b8bb446f49399b0469e427c9e5754))
* **proxy:** give each mcp connection its own limit, 120 calls a minute of which at most 30 changes ([#77](https://github.com/optiq-io/qbrix/issues/77)) ([6c13ebd](https://github.com/optiq-io/qbrix/commit/6c13ebd104c519e99e6f6604eaa2a4e51a155770))
* **proxy:** list the workspace's changes and undo one over http and mcp, behind the next switch ([#101](https://github.com/optiq-io/qbrix/issues/101)) ([bf6b110](https://github.com/optiq-io/qbrix/commit/bf6b110e4ef4682e93d652237828a1845b4951e6))
* **proxy:** pause a live loop when qbrix fails its decisions, as a change made by qbrix, behind the next switch ([#78](https://github.com/optiq-io/qbrix/issues/78)) ([118574f](https://github.com/optiq-io/qbrix/commit/118574f942acf6667bf890fb350d95a5ddca47f7))
* **proxy:** read loops over the API: get, list with each loop's latest change, cycles and history, behind the next switch ([#70](https://github.com/optiq-io/qbrix/issues/70)) ([f8471f7](https://github.com/optiq-io/qbrix/commit/f8471f794a2391297e2c8beaf949685d63315290))
* **proxy:** record a loop's milestones as events, and read Ahead from the leader, behind the next switch ([#112](https://github.com/optiq-io/qbrix/issues/112)) ([4de51f6](https://github.com/optiq-io/qbrix/commit/4de51f638227fd25f627173f6767b6efff5196f2))
* **proxy:** record every write as a change, with who made it, before and after ([#52](https://github.com/optiq-io/qbrix/issues/52)) ([d587be0](https://github.com/optiq-io/qbrix/commit/d587be039caff9e92d14a2844dfdb1c87805053a))
* **proxy:** remove per-user API keys and the gRPC auth service ([#209](https://github.com/optiq-io/qbrix/issues/209)) ([f61929a](https://github.com/optiq-io/qbrix/commit/f61929a161e90af35c6541e2973f9a5702942183))
* **proxy:** remove the next switch and serve loops as qbrix ([#206](https://github.com/optiq-io/qbrix/issues/206)) ([e0d81e4](https://github.com/optiq-io/qbrix/commit/e0d81e4b11fc4a8daccb815aac54b016f3f78382))
* **proxy:** resume a paused loop as a change a person makes, behind the next switch ([#72](https://github.com/optiq-io/qbrix/issues/72)) ([372219e](https://github.com/optiq-io/qbrix/commit/372219ee64ed1177aa29619fa400a25ad7bb6443))
* **proxy:** serve a loop's results from the ledger: share, waiting, lift and health, behind the next switch ([#71](https://github.com/optiq-io/qbrix/issues/71)) ([9f95420](https://github.com/optiq-io/qbrix/commit/9f954209f01c64e74581f5dd80813b0f713ab822))
* **proxy:** serve first_user in /auth/config, so register can tell the person setting up an install ([#223](https://github.com/optiq-io/qbrix/issues/223)) ([15a9e64](https://github.com/optiq-io/qbrix/commit/15a9e643b9189756f55bbcda0b80052690f06219))
* **proxy:** serve qbrix's MCP server at /mcp with the skeleton tools, behind the next switch ([#75](https://github.com/optiq-io/qbrix/issues/75)) ([ec9d28d](https://github.com/optiq-io/qbrix/commit/ec9d28d243c8ca89daf8723409874c7d7448b95f))
* **proxy:** serve select(loop, context) with an option, a request_id and a reason, behind the next switch ([#64](https://github.com/optiq-io/qbrix/issues/64)) ([d5514f9](https://github.com/optiq-io/qbrix/commit/d5514f92401b46af35109e9e59353ea26d9f4a6f))
* **proxy:** show why and when a loop paused, with its evidence in history, the loops list and one loop's read ([#80](https://github.com/optiq-io/qbrix/issues/80)) ([b0ce4fc](https://github.com/optiq-io/qbrix/commit/b0ce4fc988907d9debd7bc000435fb548c9e8945))
* **proxy:** sign connections in with OAuth 2.1, qbrix as its own authorization server, behind the next switch ([#73](https://github.com/optiq-io/qbrix/issues/73)) ([6cae619](https://github.com/optiq-io/qbrix/commit/6cae6197705057ac1127e74b9eb8262ed99ceab1))
* **proxy:** undo a recorded change as a new change, restoring what was learned ([#53](https://github.com/optiq-io/qbrix/issues/53)) ([338ab70](https://github.com/optiq-io/qbrix/commit/338ab70b948e456d988f3dbc7645f7ddeb436315))
* run analytics on every install ([#51](https://github.com/optiq-io/qbrix/issues/51)) ([af909da](https://github.com/optiq-io/qbrix/commit/af909da5f0faca0ba8824c3dda4bc294600860bc))
* **selfhost:** set a fresh install's hostname, serve the Helm example over TLS, and require the secret box key ([#207](https://github.com/optiq-io/qbrix/issues/207)) ([edf2c03](https://github.com/optiq-io/qbrix/commit/edf2c03d9070e91c7cb747c9786f4bc5c14d2e59))
* **ui:** add the next console's controls and overlays: buttons, fields, menus, hover cards, dialogs, sheets and toasts ([#85](https://github.com/optiq-io/qbrix/issues/85)) ([fd2e6f4](https://github.com/optiq-io/qbrix/commit/fd2e6f43c975448406fcf08403f7d3be9133618a))
* **ui:** add the next console's empty, loading and error states: empty, skeletons, not found, couldn't load, offline and larger screen ([#87](https://github.com/optiq-io/qbrix/issues/87)) ([3382714](https://github.com/optiq-io/qbrix/commit/3382714e9b25e5bb636d6dab0e365e7d8c838d8f))
* **ui:** add the next console's entity forms and object page, list, change and health modules ([#88](https://github.com/optiq-io/qbrix/issues/88)) ([08253a5](https://github.com/optiq-io/qbrix/commit/08253a5b18210483aac46d6c2a736d51a15c86ec))
* **ui:** add the next console's share of decisions chart and living numbers ([#90](https://github.com/optiq-io/qbrix/issues/90)) ([66eaf4e](https://github.com/optiq-io/qbrix/commit/66eaf4eb1e29f947e0399a2a4e58cb95ba0f07ef))
* **ui:** add the next console's time rail and stream modules ([#89](https://github.com/optiq-io/qbrix/issues/89)) ([301b6b1](https://github.com/optiq-io/qbrix/commit/301b6b1cb081712e57043f6fc166fdac64879573))
* **ui:** add the next console's wire and staged-change modules ([#103](https://github.com/optiq-io/qbrix/issues/103)) ([e55b1bf](https://github.com/optiq-io/qbrix/commit/e55b1bfa8bda1e13249344235a6a2d7d1a7fa854))


### Bug Fixes

* **auth:** keep member changes inside the workspace and keep an admin ([#203](https://github.com/optiq-io/qbrix/issues/203)) ([0982031](https://github.com/optiq-io/qbrix/commit/0982031107658f7b02cda47c79d57d2bc1a4c59a))
* **ci:** refresh the console image's packages daily, so a cached layer can't hold a fixed CVE back ([#181](https://github.com/optiq-io/qbrix/issues/181)) ([b0675e2](https://github.com/optiq-io/qbrix/commit/b0675e2ad224cf32700c3fc0f6413d4e2e330863))
* **console:** apply alpine security updates to the console image ([#119](https://github.com/optiq-io/qbrix/issues/119)) ([ae3131e](https://github.com/optiq-io/qbrix/commit/ae3131ee9602fadcaf54a8450e864d171d82abf1))
* **console:** bump next to 15.5.28 for the image optimizer advisory ([#82](https://github.com/optiq-io/qbrix/issues/82)) ([005e784](https://github.com/optiq-io/qbrix/commit/005e7845905a1f9abf7f19f8b35f46e008544630))
* **console:** count the loop header's items as events, never as this week ([#233](https://github.com/optiq-io/qbrix/issues/233)) ([2bf80f5](https://github.com/optiq-io/qbrix/commit/2bf80f5c55b14e0c4bd98aa439265f429b78d783))
* **console:** match the next sidebar's pinned rows to the design ([#104](https://github.com/optiq-io/qbrix/issues/104)) ([f556b9c](https://github.com/optiq-io/qbrix/commit/f556b9ca7f25a957163a15013dda958bf16226c7))
* **console:** only follow same-origin paths after sign-in, and keep them through registration ([#44](https://github.com/optiq-io/qbrix/issues/44)) ([42e1b82](https://github.com/optiq-io/qbrix/commit/42e1b8238478d0428d670b9f5d7992d45adab2b9))
* **console:** open Connect your client from the set up card's connect step ([#220](https://github.com/optiq-io/qbrix/issues/220)) ([55cd193](https://github.com/optiq-io/qbrix/commit/55cd193e9ff70f90cdece58c124b7aae8a54b9ba))
* **console:** open Retire loop and Delete draft from the loop menu on every tab ([#230](https://github.com/optiq-io/qbrix/issues/230)) ([73cd39e](https://github.com/optiq-io/qbrix/commit/73cd39e7426c24dda904b3cd7aab92b92a3d2f0e))
* **console:** open settings pages again, reading their path without the old /next prefix ([#224](https://github.com/optiq-io/qbrix/issues/224)) ([601d374](https://github.com/optiq-io/qbrix/commit/601d37467f67b413734a8ddd73a40080ac3b0b85))
* **console:** say what an undo undid, why Ahead is a dash, and give a change one address ([#217](https://github.com/optiq-io/qbrix/issues/217)) ([e74dff1](https://github.com/optiq-io/qbrix/commit/e74dff15ff6ef639a322e4edcfeb23731b73cb2c))
* **console:** serve the design token sheet only under next dev ([#234](https://github.com/optiq-io/qbrix/issues/234)) ([ee51c69](https://github.com/optiq-io/qbrix/commit/ee51c69502b39cc8480ade7c44179650a393d810))
* **console:** wait for the deployment config before a page decides next is off ([#197](https://github.com/optiq-io/qbrix/issues/197)) ([ae2adc3](https://github.com/optiq-io/qbrix/commit/ae2adc3754e41cf20b40c20ee8e690914baaf2cf))
* **deps:** bump certifi to 2026.10.19 ([#50](https://github.com/optiq-io/qbrix/issues/50)) ([3648e1b](https://github.com/optiq-io/qbrix/commit/3648e1bec250fbed2f6c219e47a53cd267f5e79e))
* **deps:** bump dnspython to 2.9.2 for CVE-2026-128089 ([#134](https://github.com/optiq-io/qbrix/issues/134)) ([6341eba](https://github.com/optiq-io/qbrix/commit/6341eba9ec404b1640477a40b5b52735eff9b8c3))
* **deps:** bump pyasn1 and record the dnspython scan exception ([#93](https://github.com/optiq-io/qbrix/issues/93)) ([81d0ecb](https://github.com/optiq-io/qbrix/commit/81d0ecb0df0785e45a516e3ba3eb5432617c2198))
* **docker:** upgrade apt in the service images ahead of the base image ([#117](https://github.com/optiq-io/qbrix/issues/117)) ([e18c302](https://github.com/optiq-io/qbrix/commit/e18c30236a0e2bfe86fc82ea6db7a5d6b37a383b))
* **docker:** upgrade openssl in the service images ahead of the base image ([#67](https://github.com/optiq-io/qbrix/issues/67)) ([71942bb](https://github.com/optiq-io/qbrix/commit/71942bb363edbc237d4c51a1ea79680abf933616))
* **docker:** upgrade pam in the service images ahead of the base image ([#159](https://github.com/optiq-io/qbrix/issues/159)) ([530eaf6](https://github.com/optiq-io/qbrix/commit/530eaf6a7d579548226f6f1d82a02f8afd661d7a))
* **docker:** upgrade shadow's login and passwd in the service images ahead of the base image ([#238](https://github.com/optiq-io/qbrix/issues/238)) ([a360657](https://github.com/optiq-io/qbrix/commit/a3606572a98971dce92609e74c523df9cff70b33))
* **motor:** load numpy's random module at start, so a cold first select stays inside the proxy's deadline ([#232](https://github.com/optiq-io/qbrix/issues/232)) ([dfb009b](https://github.com/optiq-io/qbrix/commit/dfb009b4214b8d5b9345edec9d65e2465c0e7546))
* **next:** open every console link agents and alerts give on a page the console serves ([#165](https://github.com/optiq-io/qbrix/issues/165)) ([79b1cd0](https://github.com/optiq-io/qbrix/commit/79b1cd02655a08fce42a4b5047638c50ddaedadf))
* **next:** stop counting an earlier cycle's outcomes against the current cycle's health ([#166](https://github.com/optiq-io/qbrix/issues/166)) ([ed85d5c](https://github.com/optiq-io/qbrix/commit/ed85d5ca83fa2d2662888a9231a0e9f15571da74))
* **proxy:** accept an outcome or track only once it is queued ([#212](https://github.com/optiq-io/qbrix/issues/212)) ([f9e84d3](https://github.com/optiq-io/qbrix/commit/f9e84d3449665544733f534cd4abeffbd297832c))
* **proxy:** hand agents the stable SDK versions, qbrix 0.4.0 and @optiqio/qbrix 0.5.0 ([#237](https://github.com/optiq-io/qbrix/issues/237)) ([f168193](https://github.com/optiq-io/qbrix/commit/f1681937d47e18003638504d3e4b6d7be2b8bd96))
* **proxy:** reconnect to motor and cortex within seconds of them coming back ([#79](https://github.com/optiq-io/qbrix/issues/79)) ([b12533e](https://github.com/optiq-io/qbrix/commit/b12533e5fbb3eccaa0d3dcfc61ba8d3f0d7d99c3))
* **proxy:** reject feedback whose token was issued to another workspace ([#59](https://github.com/optiq-io/qbrix/issues/59)) ([46ca789](https://github.com/optiq-io/qbrix/commit/46ca789ce5246635c5f866713ced1ac1616332c9))
* **redis:** never evict, persist every second, and size the streams to fit ([#48](https://github.com/optiq-io/qbrix/issues/48)) ([c12a7fa](https://github.com/optiq-io/qbrix/commit/c12a7fae367baaa7d223bdc981758a097b024cda))
* **store:** stream workers set up their consumer group in the retry loop ([#16](https://github.com/optiq-io/qbrix/issues/16)) ([20aec13](https://github.com/optiq-io/qbrix/commit/20aec138d20e890717e67297e4343a4d0e77422e))
* **streams:** trim fanned-out streams to what every group has acked ([#49](https://github.com/optiq-io/qbrix/issues/49)) ([454ccef](https://github.com/optiq-io/qbrix/commit/454ccef18ddbb58c0b13693f9deec5224c7b4705))
* **web:** exclude nested node_modules from the console build context ([#60](https://github.com/optiq-io/qbrix/issues/60)) ([5d0db2d](https://github.com/optiq-io/qbrix/commit/5d0db2db5beba8992828d95a8bd593813da3638a))

## [0.2.0](https://github.com/optiq-io/qbrix/compare/v0.1.0...v0.2.0) (2026-09-27)


### ⚠ BREAKING CHANGES

* **proxy:** /api/v1/ee/insight/* and /api/v1/ee/event/* return 404. Use /api/v1/insight/* and /api/v1/event/*, and upgrade the qbrix MCP server.

### Code Refactoring

* **proxy:** drop the /api/v1/ee analytics aliases ([#11](https://github.com/optiq-io/qbrix/issues/11)) ([7c78893](https://github.com/optiq-io/qbrix/commit/7c78893480110bdfcbc9827e3fb442fe865f9675))

## [0.1.0](https://github.com/optiq-io/qbrix/compare/v0.1.0...v0.1.0) (2026-09-27)


### Features

* first public release ([#2](https://github.com/optiq-io/qbrix/issues/2)) ([2d90197](https://github.com/optiq-io/qbrix/commit/2d90197ffe2ecc374b784f00fe974c7a95cfac9a))
