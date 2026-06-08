"""通知通道抽象基类"""
from abc import ABC, abstractmethod


class NotificationChannel(ABC):
    """所有通知通道的统一接口"""

    name: str = "base"

    @abstractmethod
    def send(self, signal: dict) -> tuple[bool, str]:
        """发送通知。返回 (success, response_text)。

        signal 字段：
        - signal_type: market/buy/sell/risk/theme
        - title: 标题
        - content: 正文
        - level: info/warning/critical
        - meta: 额外字段（dict）
        """
        ...
