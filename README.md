# OpenLVPA

**量价时空双线多维交易系统。**

Lion Volume Price Action.

OpenLVPA 把 OpenBitFun 与 OpenAlgo 两套原版软件合成一件产物，成品只有一件。OpenBitFun 的原生外壳 NSH 即唯一的桌面壳；OpenAlgo 是 Python 后端加静态前端，以 MiniApp payload 承载，由 OpenBitFun 的托管 Python 运行，落用户配置位置。

上游源码不入本仓。它由下面两条命令各自跑通的整条链在链内取入，取入的那一步不单独发命令，本仓只存组装、接缝与扩展。取用声明见 `NOTICE`。

OpenBitFun 的后端编进同一个 workspace，只能有一份的那几个 crate 按它们各自的要求收敛，其余照携，全量编译时冲突在解析期一次判清。OpenAlgo 不经编译。

## 两条命令

```
pnpm run desktop:dev
```

全链路开发模式，改一处源码即生效。

```
pnpm run desktop:build
```

全链路出包模式，一次交出可安装的成品。

两条命令都从一份干净克隆起跑通全程，中途不发第二条命令。中间产物落 `.lvpa/`，安装包落 `.lvpa/` 之下。

## 许可证

本成品按 GNU Affero General Public License version 3 分发，全文见 `LICENSE`。

OpenBitFun 部分另按 MIT 授权，全文见 `LICENSE-MIT`，其版权声明随每一份副本保留。

两处上游的地址、分支与许可证归类见 `NOTICE`。
