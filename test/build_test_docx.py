import os
import re
import zipfile
from docx_parts import CONTENT_TYPES, DOC_RELS, NUMBERING, RELS, STYLES


def xml_escape(text: str) -> str:
    return (
        text.replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace('"', "&quot;")
    )


def p(text: str, style=None, align=None, bold=False, italic=False, color=None, list_num=None, list_lvl=0) -> str:
    ppr_parts = []
    if style:
        ppr_parts.append(f'<w:pStyle w:val="{style}"/>')
    if align:
        ppr_parts.append(f'<w:jc w:val="{align}"/>')
    if list_num is not None:
        ppr_parts.append(f'<w:numPr><w:ilvl w:val="{list_lvl}"/><w:numId w:val="{list_num}"/></w:numPr>')
    ppr = f"<w:pPr>{''.join(ppr_parts)}</w:pPr>" if ppr_parts else ""
    rpr_parts = []
    if bold:
        rpr_parts.append("<w:b/>")
    if italic:
        rpr_parts.append("<w:i/>")
    if color:
        rpr_parts.append(f'<w:color w:val="{color}"/>')
    rpr = f"<w:rPr>{''.join(rpr_parts)}</w:rPr>" if rpr_parts else ""
    return f'<w:p>{ppr}<w:r>{rpr}<w:t xml:space="preserve">{xml_escape(text)}</w:t></w:r></w:p>'


def cell(paragraphs_xml: str, colspan=1, vmerge=None) -> str:
    tcpr = []
    if colspan > 1:
        tcpr.append(f'<w:gridSpan w:val="{colspan}"/>')
    if vmerge == "restart":
        tcpr.append('<w:vMerge w:val="restart"/>')
    elif vmerge == "continue":
        tcpr.append('<w:vMerge/>')
    tcpr_xml = f"<w:tcPr>{''.join(tcpr)}</w:tcPr>" if tcpr else ""
    return f"<w:tc>{tcpr_xml}{paragraphs_xml}</w:tc>"


def read_demo_blocks(repo_root: str):
    pane_path = os.path.join(repo_root, "src", "components", "workbench", "SourcePane.tsx")
    with open(pane_path, "r", encoding="utf-8") as f:
        src = f.read()
    zh_match = re.search(r"const DEMO_TEXT_ZH = `([^`]+)`;", src)
    en_match = re.search(r"const DEMO_TEXT_EN = `([^`]+)`;", src)
    zh_lines = [line.strip() for line in (zh_match.group(1) if zh_match else "").splitlines() if line.strip()]
    en_lines = [line.strip() for line in (en_match.group(1) if en_match else "").splitlines() if line.strip()]
    return zh_lines, en_lines


def main():
    test_dir = os.path.dirname(os.path.abspath(__file__))
    repo_root = os.path.dirname(test_dir)
    zh_lines, en_lines = read_demo_blocks(repo_root)

    zh_line_0 = zh_lines[0] if len(zh_lines) > 0 else "甲方：北京星辰科技有限公司"
    zh_line_1 = zh_lines[1] if len(zh_lines) > 1 else "联系人：张三"
    zh_line_2 = zh_lines[2] if len(zh_lines) > 2 else ""
    zh_line_3 = zh_lines[3] if len(zh_lines) > 3 else ""
    zh_line_4 = zh_lines[4] if len(zh_lines) > 4 else ""
    en_line_0 = en_lines[0] if len(en_lines) > 0 else "Client: Acme Global LLC"
    en_line_1 = en_lines[1] if len(en_lines) > 1 else ""
    en_line_2 = en_lines[2] if len(en_lines) > 2 else ""
    en_line_3 = en_lines[3] if len(en_lines) > 3 else ""

    core = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties"
  xmlns:dc="http://purl.org/dc/elements/1.1/">
  <dc:title>星辰科技与Acme战略合作协议（脱敏综合测试长文档）</dc:title>
  <dc:subject>法务合同与跨境合规脱敏测试</dc:subject>
  <dc:creator>张三</dc:creator>
  <cp:keywords>星辰科技, 内部机密, 敏感测试</cp:keywords>
  <dc:description>用于验证导出时 docProps/core.xml 作者元数据自动清空</dc:description>
  <cp:lastModifiedBy>李梅</cp:lastModifiedBy>
</cp:coreProperties>"""

    header = f"""<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:p><w:pPr><w:jc w:val="right"/></w:pPr><w:r><w:rPr><w:color w:val="64748B"/><w:sz w:val="18"/></w:rPr>
  <w:t>机密文件 · {xml_escape(zh_line_0)}</w:t></w:r></w:p>
</w:hdr>"""

    footer = f"""<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:color w:val="64748B"/><w:sz w:val="18"/></w:rPr>
  <w:t>归档联络 · {xml_escape(zh_line_1)}</w:t></w:r></w:p>
</w:ftr>"""

    comments = f"""<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:comments xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:comment w:id="0" w:author="李梅" w:date="2026-12-06T10:00:00Z">
    <w:p><w:r><w:t>法务批注：请再次核对甲方信息（{xml_escape(zh_line_2)}）是否准确。</w:t></w:r></w:p>
  </w:comment>
  <w:comment w:id="1" w:author="Alice Johnson" w:date="2026-12-06T11:30:00Z">
    <w:p><w:r><w:t>Legal Note: {xml_escape(en_line_0)} / {xml_escape(en_line_1)}</w:t></w:r></w:p>
  </w:comment>
</w:comments>"""

    footnotes = f"""<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:footnotes xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:footnote w:type="separator" w:id="-1"><w:p><w:r><w:separator/></w:r></w:p></w:footnote>
  <w:footnote w:id="1">
    <w:p><w:r><w:t>脚注1：本协议收款结算由上海华润置地有限公司财务专员李梅复核，详情见：{xml_escape(zh_line_3)}。</w:t></w:r></w:p>
  </w:footnote>
</w:footnotes>"""

    endnotes = f"""<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:endnotes xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:endnote w:type="separator" w:id="-1"><w:p><w:r><w:separator/></w:r></w:p></w:endnote>
  <w:endnote w:id="1">
    <w:p><w:r><w:t>尾注1：海外结算参考信息：{xml_escape(en_line_2)}。</w:t></w:r></w:p>
  </w:endnote>
</w:endnotes>"""

    # Fragmented run test: split "张三" and "北京星辰科技有限公司" across multiple styled <w:t> runs
    fragmented_para = """<w:p>
      <w:r><w:t xml:space="preserve">甲方项目总负责人：</w:t></w:r>
      <w:r><w:rPr><w:b/></w:rPr><w:t>张</w:t></w:r>
      <w:r><w:rPr><w:b/><w:color w:val="1D4ED8"/></w:rPr><w:t>三</w:t></w:r>
      <w:r><w:t xml:space="preserve">（隶属 </w:t></w:r>
      <w:r><w:rPr><w:u w:val="single"/></w:rPr><w:t>北京星辰</w:t></w:r>
      <w:r><w:rPr><w:b/><w:color w:val="B91C1C"/></w:rPr><w:t>科技有限公司</w:t></w:r>
      <w:r><w:t>），用于专门验证跨 Run 碎片化文本的识别与无损回写。</w:t></w:r>
    </w:p>"""

    track_change_para = f"""<w:p>
      <w:r><w:t xml:space="preserve">合同履约对接人已更新为：</w:t></w:r>
      <w:del w:id="10" w:author="张三" w:date="2026-12-05T08:00:00Z">
        <w:r><w:delText>已离职旧联系人赵六（此段位于 w:del 修订删除节点内，不应纳入识别）</w:delText></w:r>
      </w:del>
      <w:ins w:id="11" w:author="李梅" w:date="2026-12-06T09:00:00Z">
        <w:r><w:t>新任对接人王建国（位于 w:ins 新增修订内，应正常脱敏：{xml_escape(zh_line_1)}）</w:t></w:r>
      </w:ins>
      <w:r><w:t>。</w:t></w:r>
    </w:p>"""

    textbox_para = f"""<w:p>
      <w:r><w:t>以下嵌入一个 DrawingML 文本框，用于验证文本框内敏感信息的识别与回写：</w:t></w:r>
      <w:r><w:drawing><wp:inline xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing">
        <wp:extent cx="4572000" cy="685800"/><wp:docPr id="2" name="AlertBox"/>
        <a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
          <a:graphicData uri="http://schemas.microsoft.com/office/word/2010/wordprocessingShape">
            <wps:wsp xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape">
              <wps:txbx><w:txbxContent>
                <w:p><w:r><w:rPr><w:b/></w:rPr><w:t>【文本框重要提示】如遇数据合规紧急事件，请立即联系深圳市腾讯计算机系统有限公司安全响应团队或张三（{xml_escape(zh_line_1)}）。</w:t></w:r></w:p>
              </w:txbxContent></wps:txbx>
            </wps:wsp>
          </a:graphicData>
        </a:graphic>
      </wp:inline></w:drawing></w:r>
    </w:p>"""

    comment_ref_para = """<w:p>
      <w:commentRangeStart w:id="0"/><w:r><w:t>本条款涉及王建国与 Alice Johnson 的双边合规确认</w:t></w:r><w:commentRangeEnd w:id="0"/><w:r><w:commentReference w:id="0"/></w:r>
      <w:r><w:t>（详见批注、页底脚注</w:t></w:r><w:r><w:footnoteReference w:id="1"/></w:r><w:r><w:t>与文末尾注</w:t></w:r><w:r><w:endnoteReference w:id="1"/></w:r><w:r><w:t>）。</w:t></w:r>
    </w:p>"""

    body = [
        p("跨境技术合作与数据合规框架协议（脱敏综合测试长文档）", style="Title", align="center"),
        p("协议编号：XC-ACME-2026-089 · 版本号：v1.2.3.4（用于验证版本号不误判为 IP）", align="center", italic=True, color="64748B"),

        p("第一章 协议各方与核心联系人（含跨 Run 碎片化与中英混排）", style="Heading1"),
        fragmented_para,
        p(f"{zh_line_0}，注册地址位于北京市朝阳区建国路88号现代城A座1502室，邮编：100022。"),
        p(f"甲方核心联络与身份核验：{zh_line_1}；{zh_line_2}；汉族。"),
        p(f"甲方金融与凭证信息：{zh_line_3}；{zh_line_4}。"),
        p(f"乙方海外主体：{en_line_0}，办公地址位于上海市浦东新区陆家嘴环路1000号恒生银行大厦22层（海外总部：742 Evergreen Terrace, Suite 400）。"),
        p(f"乙方跨境合规资料：{en_line_1}；{en_line_2}；{en_line_3}。"),

        p("第二章 项目成员与结算信息总表（含表头、横向合并与纵向合并单元格）", style="Heading1"),
        f"""<w:tbl>
          <w:tblPr><w:tblBorders>
            <w:top w:val="single" w:sz="4" w:color="CBD5E1"/><w:left w:val="single" w:sz="4" w:color="CBD5E1"/>
            <w:bottom w:val="single" w:sz="4" w:color="CBD5E1"/><w:right w:val="single" w:sz="4" w:color="CBD5E1"/>
            <w:insideH w:val="single" w:sz="4" w:color="CBD5E1"/><w:insideV w:val="single" w:sz="4" w:color="CBD5E1"/>
          </w:tblBorders></w:tblPr>
          <w:tr><w:trPr><w:tblHeader/></w:trPr>
            {cell(p("所属机构", bold=True))}{cell(p("姓名与角色", bold=True))}{cell(p("联系方式与结算信息", bold=True), colspan=2)}
          </w:tr>
          <w:tr>
            {cell(p("北京星辰科技有限公司"), vmerge="restart")}{cell(p("张三（项目经理）"))}
            {cell(p(zh_line_1) + p(zh_line_2))}{cell(p(zh_line_3))}
          </w:tr>
          <w:tr>
            {cell(p(""), vmerge="continue")}{cell(p("王建国（技术架构师）"))}
            {cell(p("常驻地址：北京市朝阳区建国路88号现代城A座1502室"))}{cell(p(zh_line_4))}
          </w:tr>
          <w:tr>
            {cell(p("Acme Global LLC"), vmerge="restart")}{cell(p("Alice Johnson（VP）"))}
            {cell(p(en_line_0) + p(en_line_1))}{cell(p(en_line_2))}
          </w:tr>
          <w:tr>
            {cell(p(""), vmerge="continue")}{cell(p("李梅（合规顾问 · 维吾尔族）"))}
            {cell(p("隶属上海华润置地有限公司"))}{cell(p(en_line_3))}
          </w:tr>
        </w:tbl>""",

        p("第三章 财务结算与运维接入清单（含有序/无序多级列表）", style="Heading1"),
        p("3.1 阶段付款计划（有序列表）", style="Heading2"),
        p(f"首付款阶段：签约后 5 个工作日内，由北京星辰科技有限公司向 Acme Global LLC 支付首笔服务费，详见：{zh_line_3}。", list_num=1, list_lvl=0),
        p(f"里程碑阶段：系统上线验收通过后，由上海华润置地有限公司财务专员李梅核验放款，参考：{en_line_2}。", list_num=1, list_lvl=0),
        p("尾款与质保阶段：质保期满 12 个月后结清剩余款项，并归档全部脱敏词表与还原记录。", list_num=1, list_lvl=0),
        p("3.2 测试环境接入清单（无序列表 + 嵌套子项）", style="Heading2"),
        p(f"主网网关与鉴权信息：{en_line_3}。", list_num=2, list_lvl=0),
        p(f"测试环境凭证样本：{zh_line_4}（请勿明文发给外部 AI）。", list_num=2, list_lvl=1),
        p("协议客户端 SDK 版本为 v2.14.3.8，数据库驱动版本为 v1.2.3.4，均应保持原样不被误杀。", list_num=2, list_lvl=0),

        p("第四章 修订记录、文本框与批注覆盖验证", style="Heading1"),
        p("4.1 修订模式（保留 w:ins，忽略 w:del）", style="Heading2"),
        track_change_para,
        p("4.2 嵌入式文本框（w:txbxContent）", style="Heading2"),
        textbox_para,
        p("4.3 批注、脚注与尾注引用", style="Heading2"),
        comment_ref_para,

        p("第五章 保密义务、合规审计与长文本滚动同步测试条款", style="Heading1"),
        p("5.1 数据跨境传输与访问控制", style="Heading2"),
        p("第一条 双方确认，北京星辰科技有限公司与 Acme Global LLC 在履行本协议过程中交换的所有客户姓名、身份标识、联系方式、金融账户及服务器配置均属于严格机密信息。未经对方书面许可，任何一方不得向第三方披露，亦不得直接将未经脱敏的原始文档上传至外部大语言模型服务。"),
        p(f"第二条 甲方指定张三与王建国作为数据保护联络官，核对范围涵盖：{zh_line_1}；乙方指定 Alice Johnson 负责海外合规备案：{en_line_0}。"),
        p(f"第三条 在项目实施阶段，凡涉及北京市朝阳区建国路88号现代城A座1502室机房或上海市浦东新区陆家嘴环路1000号恒生银行大厦22层灾备中心的网络配置与鉴权凭证（{zh_line_4}），均须在本地完成脱敏后再进行外部技术咨询。"),
        p("5.2 审计、违约责任与争议解决", style="Heading2"),
        p(f"第四条 任意一方有权每季度发起一次合规抽检，抽检结果应抄送上海华润置地有限公司合规部李梅。若发现未按规范脱敏导致敏感信息外泄，违约方应承担违约赔偿责任（参考结算条款：{zh_line_3}）。"),
        p("第五条 本协议履行期间如发生争议，双方应首先通过友好协商解决；协商不成的，提交北京仲裁委员会按现行仲裁规则进行仲裁。协议文本一式四份，甲方北京星辰科技有限公司执两份，乙方 Acme Global LLC 执两份，具有同等法律效力。"),
        p("第六条 为充分测试长文档下的双侧块锚点居中同步滚动效果，本章节特意保留多段连续法务条款与底部签署表格。滚动左侧或右侧任意一栏时，另一栏应自动将当前视口中线对应的段落或表格平稳对齐至视口中央。"),
        p("5.3 签署页核对表", style="Heading2"),
        f"""<w:tbl>
          <w:tblPr><w:tblBorders>
            <w:top w:val="single" w:sz="4" w:color="CBD5E1"/><w:left w:val="single" w:sz="4" w:color="CBD5E1"/>
            <w:bottom w:val="single" w:sz="4" w:color="CBD5E1"/><w:right w:val="single" w:sz="4" w:color="CBD5E1"/>
            <w:insideH w:val="single" w:sz="4" w:color="CBD5E1"/><w:insideV w:val="single" w:sz="4" w:color="CBD5E1"/>
          </w:tblBorders></w:tblPr>
          <w:tr><w:trPr><w:tblHeader/></w:trPr>
            {cell(p("签署方", bold=True))}{cell(p("授权代表", bold=True))}{cell(p("签章与联系方式", bold=True))}
          </w:tr>
          <w:tr>{cell(p("甲方：北京星辰科技有限公司"))}{cell(p("张三"))}{cell(p(zh_line_1))}</w:tr>
          <w:tr>{cell(p("乙方：Acme Global LLC"))}{cell(p("Alice Johnson"))}{cell(p(en_line_0))}</w:tr>
          <w:tr>{cell(p("见证方：上海华润置地有限公司"))}{cell(p("李梅"))}{cell(p(zh_line_2))}</w:tr>
        </w:tbl>""",
        p("—— 本测试文档全文完（用于验证底部同步滚动居中对齐与导出词表完整汇总） ——", align="center", italic=True, color="64748B"),
    ]

    document = f"""<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
  xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <w:body>
    {''.join(body)}
    <w:sectPr>
      <w:headerReference w:type="default" r:id="rIdHeader"/>
      <w:footerReference w:type="default" r:id="rIdFooter"/>
      <w:pgSz w:w="11906" w:h="16838"/>
      <w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720"/>
    </w:sectPr>
  </w:body>
</w:document>"""

    out_path = os.path.join(test_dir, "综合脱敏测试长文档.docx")
    with zipfile.ZipFile(out_path, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("[Content_Types].xml", CONTENT_TYPES)
        zf.writestr("_rels/.rels", RELS)
        zf.writestr("docProps/core.xml", core)
        zf.writestr("word/_rels/document.xml.rels", DOC_RELS)
        zf.writestr("word/document.xml", document)
        zf.writestr("word/styles.xml", STYLES)
        zf.writestr("word/numbering.xml", NUMBERING)
        zf.writestr("word/header1.xml", header)
        zf.writestr("word/footer1.xml", footer)
        zf.writestr("word/comments.xml", comments)
        zf.writestr("word/footnotes.xml", footnotes)
        zf.writestr("word/endnotes.xml", endnotes)

    print(f"Generated {out_path} ({os.path.getsize(out_path)} bytes)")


if __name__ == "__main__":
    main()
