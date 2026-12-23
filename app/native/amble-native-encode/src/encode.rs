//! Capture or synthesise a frame, convert it to P010 on the GPU (D3D11 video processor, with
//! explicit colour spaces) and encode it with the GPU vendor's Media Foundation hardware encoder.
use crate::pattern::{self, Pattern};
use std::io::Write;
use std::mem::ManuallyDrop;
use std::time::Instant;
use windows::core::{Error, Interface, Result};
use windows::Win32::Foundation::{E_FAIL, HMODULE};
use windows::Win32::Graphics::Direct3D::*;
use windows::Win32::Graphics::Direct3D11::*;
use windows::Win32::Graphics::Dxgi::Common::*;
use windows::Win32::Graphics::Dxgi::*;
use windows::Win32::Media::MediaFoundation::*;
use windows::Win32::System::Com::{CoInitializeEx, COINIT_MULTITHREADED};
use windows::Win32::System::Variant::{VARIANT, VARIANT_0, VARIANT_0_0, VARIANT_0_0_0, VT_UI4};

#[derive(Clone, Copy, PartialEq, Eq)]
enum Codec {
    Hevc,
    Av1,
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Source {
    Synthetic(Pattern),
    Desktop,
}

struct Options {
    codec: Codec,
    source: Source,
    width: u32,
    height: u32,
    frames: u32,
    fps: u32,
    bitrate_kbps: u32,
    out: String,
    report: Option<String>,
    index: Option<String>,
    adapter: Option<u32>,
}

fn parse(args: &[String]) -> std::result::Result<Options, String> {
    let mut o = Options {
        codec: Codec::Hevc,
        source: Source::Synthetic(Pattern::Sdr10),
        width: 1920,
        height: 1080,
        frames: 120,
        fps: 60,
        bitrate_kbps: 30_000,
        out: "out.bin".into(),
        report: None,
        index: None,
        adapter: None,
    };
    let mut i = 0;
    while i < args.len() {
        let key = args[i].as_str();
        let val = args.get(i + 1).ok_or(format!("{key} needs a value"))?;
        let num = || {
            val.parse::<u32>()
                .map_err(|_| format!("{key}: not a number"))
        };
        match key {
            "--codec" => {
                o.codec = match val.as_str() {
                    "hevc" => Codec::Hevc,
                    "av1" => Codec::Av1,
                    _ => return Err("--codec is hevc or av1".into()),
                }
            }
            "--source" => {
                o.source = match val.as_str() {
                    "sdr10" => Source::Synthetic(Pattern::Sdr10),
                    "pq" => Source::Synthetic(Pattern::Pq),
                    "desktop" => Source::Desktop,
                    _ => return Err("--source is sdr10, pq or desktop".into()),
                }
            }
            "--width" => o.width = num()?,
            "--height" => o.height = num()?,
            "--frames" => o.frames = num()?,
            "--fps" => o.fps = num()?,
            "--bitrate-kbps" => o.bitrate_kbps = num()?,
            "--adapter" => o.adapter = Some(num()?),
            "--out" => o.out = val.clone(),
            "--report" => o.report = Some(val.clone()),
            "--index" => o.index = Some(val.clone()),
            _ => return Err(format!("unknown option {key}")),
        }
        i += 2;
    }
    if !o.width.is_multiple_of(2) || !o.height.is_multiple_of(2) || o.width == 0 || o.height == 0 {
        return Err("width and height must be even and non-zero".into());
    }
    Ok(o)
}

fn fail(msg: &str) -> Error {
    eprintln!("{msg}");
    Error::from(E_FAIL)
}

struct Gpu {
    device: ID3D11Device,
    context: ID3D11DeviceContext,
    adapter_name: String,
    adapter: IDXGIAdapter1,
}

unsafe fn pick_adapter(preferred: Option<u32>) -> Result<(IDXGIAdapter1, String)> {
    let factory: IDXGIFactory1 = CreateDXGIFactory1()?;
    let mut best: Option<(IDXGIAdapter1, String, usize)> = None;
    let mut i = 0;
    while let Ok(a) = factory.EnumAdapters1(i) {
        let d = a.GetDesc1()?;
        let name = String::from_utf16_lossy(&d.Description)
            .trim_end_matches('\0')
            .to_string();
        eprintln!(
            "adapter {i}: {name} ({} MiB dedicated)",
            d.DedicatedVideoMemory >> 20
        );
        if preferred == Some(i) {
            return Ok((a, name));
        }
        let software = d.Flags & DXGI_ADAPTER_FLAG_SOFTWARE.0 as u32 != 0;
        if !software && best.as_ref().is_none_or(|b| d.DedicatedVideoMemory > b.2) {
            best = Some((a, name, d.DedicatedVideoMemory));
        }
        i += 1;
    }
    best.map(|b| (b.0, b.1))
        .ok_or_else(|| fail("no hardware adapter"))
}

unsafe fn create_gpu(preferred: Option<u32>) -> Result<Gpu> {
    let (adapter, adapter_name) = pick_adapter(preferred)?;
    let mut device = None;
    let mut context = None;
    D3D11CreateDevice(
        &adapter,
        D3D_DRIVER_TYPE_UNKNOWN,
        HMODULE::default(),
        D3D11_CREATE_DEVICE_BGRA_SUPPORT | D3D11_CREATE_DEVICE_VIDEO_SUPPORT,
        Some(&[D3D_FEATURE_LEVEL_11_1, D3D_FEATURE_LEVEL_11_0]),
        D3D11_SDK_VERSION,
        Some(&mut device),
        None,
        Some(&mut context),
    )?;
    let device = device.ok_or_else(|| fail("no device"))?;
    let context = context.ok_or_else(|| fail("no context"))?;
    if let Ok(mt) = device.cast::<ID3D11Multithread>() {
        let _ = mt.SetMultithreadProtected(true);
    }
    Ok(Gpu {
        device,
        context,
        adapter_name,
        adapter,
    })
}

fn texture(
    gpu: &Gpu,
    w: u32,
    h: u32,
    format: DXGI_FORMAT,
    bind: u32,
    data: Option<&[u32]>,
) -> Result<ID3D11Texture2D> {
    let desc = D3D11_TEXTURE2D_DESC {
        Width: w,
        Height: h,
        MipLevels: 1,
        ArraySize: 1,
        Format: format,
        SampleDesc: DXGI_SAMPLE_DESC {
            Count: 1,
            Quality: 0,
        },
        Usage: D3D11_USAGE_DEFAULT,
        BindFlags: bind,
        CPUAccessFlags: 0,
        MiscFlags: 0,
    };
    let init = data.map(|d| D3D11_SUBRESOURCE_DATA {
        pSysMem: d.as_ptr() as *const _,
        SysMemPitch: w * 4,
        SysMemSlicePitch: 0,
    });
    let mut tex = None;
    unsafe {
        gpu.device
            .CreateTexture2D(&desc, init.as_ref().map(|i| i as *const _), Some(&mut tex))?;
    }
    tex.ok_or_else(|| fail("texture"))
}

struct Converter {
    video_context: ID3D11VideoContext,
    video_device: ID3D11VideoDevice,
    enumerator: ID3D11VideoProcessorEnumerator,
    processor: ID3D11VideoProcessor,
}

unsafe fn converter(
    gpu: &Gpu,
    w: u32,
    h: u32,
    input_space: DXGI_COLOR_SPACE_TYPE,
    output_space: DXGI_COLOR_SPACE_TYPE,
) -> Result<Converter> {
    let video_device: ID3D11VideoDevice = gpu.device.cast()?;
    let video_context: ID3D11VideoContext = gpu.context.cast()?;
    let desc = D3D11_VIDEO_PROCESSOR_CONTENT_DESC {
        InputFrameFormat: D3D11_VIDEO_FRAME_FORMAT_PROGRESSIVE,
        InputFrameRate: DXGI_RATIONAL {
            Numerator: 60,
            Denominator: 1,
        },
        InputWidth: w,
        InputHeight: h,
        OutputFrameRate: DXGI_RATIONAL {
            Numerator: 60,
            Denominator: 1,
        },
        OutputWidth: w,
        OutputHeight: h,
        Usage: D3D11_VIDEO_USAGE_PLAYBACK_NORMAL,
    };
    let enumerator = video_device.CreateVideoProcessorEnumerator(&desc)?;
    for (n, f) in [
        ("R10G10B10A2", DXGI_FORMAT_R10G10B10A2_UNORM),
        ("B8G8R8A8", DXGI_FORMAT_B8G8R8A8_UNORM),
        ("R16G16B16A16F", DXGI_FORMAT_R16G16B16A16_FLOAT),
        ("P010", DXGI_FORMAT_P010),
    ] {
        let flags = enumerator.CheckVideoProcessorFormat(f).unwrap_or(0);
        eprintln!(
            "video processor {n}: input={} output={}",
            flags & 1 != 0,
            flags & 2 != 0
        );
    }
    let processor = video_device.CreateVideoProcessor(&enumerator, 0)?;
    // Explicit DXGI colour spaces on both sides. The driver applies the transfer conversion these
    // imply (measured: a G22 desktop ramp comes out on the BT.709 curve, not code-for-code).
    let vc1: ID3D11VideoContext1 = video_context.cast()?;
    vc1.VideoProcessorSetStreamColorSpace1(&processor, 0, input_space);
    vc1.VideoProcessorSetOutputColorSpace1(&processor, output_space);
    Ok(Converter {
        video_context,
        video_device,
        enumerator,
        processor,
    })
}

unsafe fn convert(c: &Converter, input: &ID3D11Texture2D, output: &ID3D11Texture2D) -> Result<()> {
    let in_desc = D3D11_VIDEO_PROCESSOR_INPUT_VIEW_DESC {
        FourCC: 0,
        ViewDimension: D3D11_VPIV_DIMENSION_TEXTURE2D,
        Anonymous: D3D11_VIDEO_PROCESSOR_INPUT_VIEW_DESC_0 {
            Texture2D: D3D11_TEX2D_VPIV {
                MipSlice: 0,
                ArraySlice: 0,
            },
        },
    };
    let mut in_view = None;
    c.video_device
        .CreateVideoProcessorInputView(input, &c.enumerator, &in_desc, Some(&mut in_view))
        .ctx("input view")?;
    let out_desc = D3D11_VIDEO_PROCESSOR_OUTPUT_VIEW_DESC {
        ViewDimension: D3D11_VPOV_DIMENSION_TEXTURE2D,
        Anonymous: D3D11_VIDEO_PROCESSOR_OUTPUT_VIEW_DESC_0 {
            Texture2D: D3D11_TEX2D_VPOV { MipSlice: 0 },
        },
    };
    let mut out_view = None;
    c.video_device
        .CreateVideoProcessorOutputView(output, &c.enumerator, &out_desc, Some(&mut out_view))
        .ctx("output view")?;
    let out_view = out_view.ok_or_else(|| fail("output view"))?;
    let stream = D3D11_VIDEO_PROCESSOR_STREAM {
        Enable: true.into(),
        pInputSurface: ManuallyDrop::new(in_view),
        ..Default::default()
    };
    c.video_context
        .VideoProcessorBlt(&c.processor, &out_view, 0, &[stream])
        .ctx("blt")
}

struct DesktopCapture {
    duplication: IDXGIOutputDuplication,
    width: u32,
    height: u32,
    format: DXGI_FORMAT,
}

unsafe fn open_desktop(gpu: &Gpu) -> Result<DesktopCapture> {
    let mut i = 0;
    while let Ok(out) = gpu.adapter.EnumOutputs(i) {
        let out1: IDXGIOutput1 = out.cast()?;
        if let Ok(dup) = out1.DuplicateOutput(&gpu.device) {
            let d = dup.GetDesc();
            let r = d.ModeDesc;
            return Ok(DesktopCapture {
                duplication: dup,
                width: r.Width,
                height: r.Height,
                format: r.Format,
            });
        }
        i += 1;
    }
    Err(fail("no output on this adapter could be duplicated (display attached to another GPU, or secure desktop)"))
}

#[derive(Default)]
struct Report {
    adapter: String,
    encoder: String,
    codec: &'static str,
    source: &'static str,
    width: u32,
    height: u32,
    frames_in: u32,
    frames_out: u32,
    bytes: u64,
    keyframes: u32,
    seconds: f64,
    first_output_ms: f64,
    avg_convert_ms: f64,
    max_convert_ms: f64,
    color: String,
}

pub fn run(args: &[String]) -> Result<()> {
    let o = parse(args).map_err(|e| fail(&e))?;
    unsafe {
        CoInitializeEx(None, COINIT_MULTITHREADED).ok()?;
        MFStartup(MF_VERSION, MFSTARTUP_FULL)?;
        let result = encode(&o);
        let _ = MFShutdown();
        result
    }
}

unsafe fn encode(o: &Options) -> Result<()> {
    let gpu = create_gpu(o.adapter)?;
    eprintln!("using adapter: {}", gpu.adapter_name);

    // Source dimensions and colour spaces.
    let (w, h, src_format, in_space, out_space, source_name, hdr): (
        u32,
        u32,
        DXGI_FORMAT,
        DXGI_COLOR_SPACE_TYPE,
        DXGI_COLOR_SPACE_TYPE,
        &'static str,
        bool,
    );
    let mut capture = None;
    match o.source {
        Source::Synthetic(Pattern::Sdr10) => {
            (w, h) = (o.width, o.height);
            src_format = DXGI_FORMAT_R10G10B10A2_UNORM;
            in_space = DXGI_COLOR_SPACE_RGB_FULL_G22_NONE_P709;
            out_space = DXGI_COLOR_SPACE_YCBCR_STUDIO_G22_LEFT_P709;
            source_name = "sdr10";
            hdr = false;
        }
        Source::Synthetic(Pattern::Pq) => {
            (w, h) = (o.width, o.height);
            src_format = DXGI_FORMAT_R10G10B10A2_UNORM;
            in_space = DXGI_COLOR_SPACE_RGB_FULL_G2084_NONE_P2020;
            out_space = DXGI_COLOR_SPACE_YCBCR_STUDIO_G2084_LEFT_P2020;
            source_name = "pq";
            hdr = true;
        }
        Source::Desktop => {
            let c = open_desktop(&gpu)?;
            (w, h, src_format) = (c.width & !1, c.height & !1, c.format);
            // Windows delivers scRGB half floats when HDR is on, 8-bit BGRA otherwise.
            if src_format == DXGI_FORMAT_R16G16B16A16_FLOAT {
                in_space = DXGI_COLOR_SPACE_RGB_FULL_G10_NONE_P709;
                out_space = DXGI_COLOR_SPACE_YCBCR_STUDIO_G2084_LEFT_P2020;
                hdr = true;
            } else {
                in_space = DXGI_COLOR_SPACE_RGB_FULL_G22_NONE_P709;
                out_space = DXGI_COLOR_SPACE_YCBCR_STUDIO_G22_LEFT_P709;
                hdr = false;
            }
            source_name = "desktop";
            capture = Some(c);
        }
    }
    let conv = converter(&gpu, w, h, in_space, out_space).ctx("video processor")?;
    let src_tex = texture(
        &gpu,
        w,
        h,
        src_format,
        (D3D11_BIND_SHADER_RESOURCE.0 | D3D11_BIND_RENDER_TARGET.0) as u32,
        None,
    )
    .ctx("source texture")?;
    let pool: Vec<ID3D11Texture2D> = (0..4)
        .map(|_| {
            texture(
                &gpu,
                w,
                h,
                DXGI_FORMAT_P010,
                (D3D11_BIND_RENDER_TARGET.0 | D3D11_BIND_SHADER_RESOURCE.0) as u32,
                None,
            )
        })
        .collect::<Result<_>>()?;

    // Encoder.
    let subtype = if o.codec == Codec::Hevc {
        MFVideoFormat_HEVC
    } else {
        MFVideoFormat_AV1
    };
    let info = MFT_REGISTER_TYPE_INFO {
        guidMajorType: MFMediaType_Video,
        guidSubtype: subtype,
    };
    let mut list: *mut Option<IMFActivate> = std::ptr::null_mut();
    let mut count = 0u32;
    MFTEnumEx(
        MFT_CATEGORY_VIDEO_ENCODER,
        MFT_ENUM_FLAG_HARDWARE | MFT_ENUM_FLAG_SORTANDFILTER,
        None,
        Some(&info),
        &mut list,
        &mut count,
    )?;
    let activates: Vec<IMFActivate> = std::slice::from_raw_parts(list, count as usize)
        .iter()
        .flatten()
        .cloned()
        .collect();
    windows::Win32::System::Com::CoTaskMemFree(Some(list as _));

    let mut token = 0u32;
    let mut manager: Option<IMFDXGIDeviceManager> = None;
    MFCreateDXGIDeviceManager(&mut token, &mut manager)?;
    let manager = manager.ok_or_else(|| fail("device manager"))?;
    manager.ResetDevice(&gpu.device, token)?;

    // Try each hardware encoder until one accepts this adapter's device and P010 input.
    let mut chosen: Option<(IMFTransform, String)> = None;
    for act in &activates {
        let mut buf = windows::core::PWSTR::null();
        let mut len = 0u32;
        let name = if act
            .GetAllocatedString(&MFT_FRIENDLY_NAME_Attribute, &mut buf, &mut len)
            .is_ok()
        {
            let s = buf.to_string().unwrap_or_default();
            windows::Win32::System::Com::CoTaskMemFree(Some(buf.0 as _));
            s
        } else {
            "hardware encoder".into()
        };
        let Ok(mft) = act.ActivateObject::<IMFTransform>() else {
            continue;
        };
        if let Ok(a) = mft.GetAttributes() {
            let _ = a.SetUINT32(&MF_TRANSFORM_ASYNC_UNLOCK, 1);
        }
        if mft
            .ProcessMessage(MFT_MESSAGE_SET_D3D_MANAGER, manager.as_raw() as usize)
            .is_err()
        {
            continue;
        }
        if configure(&mft, o, w, h, hdr).ctx("configure").is_ok() {
            chosen = Some((mft, name));
            break;
        }
    }
    let (mft, encoder_name) = chosen
        .ok_or_else(|| fail("no hardware encoder accepted 10-bit P010 input on this adapter"))?;
    eprintln!("encoder: {encoder_name}");

    let gen: IMFMediaEventGenerator = mft.cast()?;
    mft.ProcessMessage(MFT_MESSAGE_COMMAND_FLUSH, 0)?;
    mft.ProcessMessage(MFT_MESSAGE_NOTIFY_BEGIN_STREAMING, 0)?;
    mft.ProcessMessage(MFT_MESSAGE_NOTIFY_START_OF_STREAM, 0)?;

    let mut out_file: Box<dyn Write> = if o.out == "-" {
        Box::new(std::io::stdout())
    } else {
        Box::new(std::io::BufWriter::new(
            std::fs::File::create(&o.out).map_err(|_| fail("cannot create output"))?,
        ))
    };

    let mut report = Report {
        adapter: gpu.adapter_name.clone(),
        encoder: encoder_name,
        codec: if o.codec == Codec::Hevc {
            "hevc"
        } else {
            "av1"
        },
        source: source_name,
        width: w,
        height: h,
        color: if hdr {
            "BT.2020 PQ (ST 2084), studio range".into()
        } else {
            "BT.709 gamma, studio range".into()
        },
        ..Default::default()
    };
    let frame_100ns = 10_000_000i64 / o.fps as i64;
    let started = Instant::now();
    let mut sent = 0u32;
    let mut drained = false;
    let mut convert_total = 0f64;
    let mut index: Vec<(u32, bool)> = Vec::new();

    loop {
        let event = gen.GetEvent(MEDIA_EVENT_GENERATOR_GET_EVENT_FLAGS(0))?;
        let kind = event.GetType()?;
        if kind == METransformNeedInput.0 as u32 {
            if sent >= o.frames {
                if !drained {
                    mft.ProcessMessage(MFT_MESSAGE_NOTIFY_END_OF_STREAM, 0)?;
                    mft.ProcessMessage(MFT_MESSAGE_COMMAND_DRAIN, 0)?;
                    drained = true;
                }
                continue;
            }
            // Fill the source texture.
            match (&o.source, &capture) {
                (Source::Synthetic(p), _) => {
                    let px = pattern::render(*p, w, h, sent);
                    gpu.context.UpdateSubresource(
                        &src_tex,
                        0,
                        None,
                        px.as_ptr() as *const _,
                        w * 4,
                        0,
                    );
                }
                (Source::Desktop, Some(c)) => {
                    let mut info = DXGI_OUTDUPL_FRAME_INFO::default();
                    let mut res = None;
                    match c.duplication.AcquireNextFrame(500, &mut info, &mut res) {
                        Ok(()) => {
                            if let Some(r) = res {
                                let t: ID3D11Texture2D = r.cast()?;
                                gpu.context
                                    .CopySubresourceRegion(&src_tex, 0, 0, 0, 0, &t, 0, None);
                            }
                            c.duplication.ReleaseFrame()?;
                        }
                        // No change on screen within the wait: encode the previous frame again.
                        Err(e) if e.code() == DXGI_ERROR_WAIT_TIMEOUT => {}
                        Err(e) => return Err(e),
                    }
                }
                _ => return Err(fail("no source")),
            }
            let target = &pool[(sent as usize) % pool.len()];
            let t0 = Instant::now();
            convert(&conv, &src_tex, target).ctx("convert to P010")?;
            let ms = t0.elapsed().as_secs_f64() * 1000.0;
            convert_total += ms;
            report.max_convert_ms = report.max_convert_ms.max(ms);

            let buffer = MFCreateDXGISurfaceBuffer(&ID3D11Texture2D::IID, target, 0, false)
                .ctx("surface buffer")?;
            let sample = MFCreateSample()?;
            sample.AddBuffer(&buffer)?;
            sample.SetSampleTime(sent as i64 * frame_100ns)?;
            sample.SetSampleDuration(frame_100ns)?;
            mft.ProcessInput(0, &sample, 0).ctx("ProcessInput")?;
            sent += 1;
            report.frames_in = sent;
        } else if kind == METransformHaveOutput.0 as u32 {
            let mut buf = [MFT_OUTPUT_DATA_BUFFER::default()];
            let mut status = 0u32;
            match mft.ProcessOutput(0, &mut buf, &mut status) {
                Ok(()) => {
                    let sample = ManuallyDrop::into_inner(std::ptr::read(&buf[0].pSample));
                    let _events = ManuallyDrop::into_inner(std::ptr::read(&buf[0].pEvents));
                    if let Some(s) = sample {
                        let media = s.ConvertToContiguousBuffer()?;
                        let mut data = std::ptr::null_mut();
                        let mut len = 0u32;
                        media.Lock(&mut data, None, Some(&mut len))?;
                        let bytes = std::slice::from_raw_parts(data, len as usize);
                        out_file
                            .write_all(bytes)
                            .map_err(|_| fail("write failed"))?;
                        media.Unlock()?;
                        if report.frames_out == 0 {
                            report.first_output_ms = started.elapsed().as_secs_f64() * 1000.0;
                        }
                        report.frames_out += 1;
                        let key = s.GetUINT32(&MFSampleExtension_CleanPoint).unwrap_or(0) != 0;
                        index.push((len, key));
                        report.bytes += len as u64;
                        if s.GetUINT32(&MFSampleExtension_CleanPoint).unwrap_or(0) != 0 {
                            report.keyframes += 1;
                        }
                    }
                }
                Err(e) if e.code() == MF_E_TRANSFORM_STREAM_CHANGE => {
                    // The encoder renegotiated its output type; nothing to do for a raw stream.
                }
                Err(e) => return Err(e),
            }
        } else if kind == METransformDrainComplete.0 as u32 {
            break;
        }
    }
    out_file.flush().ok();
    if let Some(path) = &o.index {
        let entries: Vec<String> = index
            .iter()
            .map(|(n, k)| format!("[{n},{}]", *k as u8))
            .collect();
        std::fs::write(path, format!("[{}]", entries.join(",")))
            .map_err(|_| fail("cannot write index"))?;
    }
    report.seconds = started.elapsed().as_secs_f64();
    report.avg_convert_ms = convert_total / sent.max(1) as f64;
    let json = format!(
        "{{\n  \"adapter\": {:?},\n  \"encoder\": {:?},\n  \"codec\": \"{}\",\n  \"source\": \"{}\",\n  \"width\": {},\n  \"height\": {},\n  \"framesIn\": {},\n  \"framesOut\": {},\n  \"keyframes\": {},\n  \"bytes\": {},\n  \"seconds\": {:.3},\n  \"fps\": {:.1},\n  \"firstOutputMs\": {:.1},\n  \"avgConvertMs\": {:.3},\n  \"maxConvertMs\": {:.3},\n  \"color\": {:?}\n}}\n",
        report.adapter, report.encoder, report.codec, report.source, report.width, report.height,
        report.frames_in, report.frames_out, report.keyframes, report.bytes, report.seconds,
        report.frames_out as f64 / report.seconds.max(1e-9), report.first_output_ms,
        report.avg_convert_ms, report.max_convert_ms, report.color
    );
    match &o.report {
        Some(path) => std::fs::write(path, &json).map_err(|_| fail("cannot write report"))?,
        None => eprint!("{json}"),
    }
    Ok(())
}

unsafe fn configure(mft: &IMFTransform, o: &Options, w: u32, h: u32, hdr: bool) -> Result<()> {
    let out = MFCreateMediaType()?;
    out.SetGUID(&MF_MT_MAJOR_TYPE, &MFMediaType_Video)?;
    out.SetGUID(
        &MF_MT_SUBTYPE,
        if o.codec == Codec::Hevc {
            &MFVideoFormat_HEVC
        } else {
            &MFVideoFormat_AV1
        },
    )?;
    out.SetUINT64(&MF_MT_FRAME_SIZE, ((w as u64) << 32) | h as u64)?;
    out.SetUINT64(&MF_MT_FRAME_RATE, ((o.fps as u64) << 32) | 1)?;
    out.SetUINT32(&MF_MT_AVG_BITRATE, o.bitrate_kbps * 1000)?;
    out.SetUINT32(&MF_MT_INTERLACE_MODE, MFVideoInterlace_Progressive.0 as u32)?;
    let profile = if o.codec == Codec::Hevc {
        eAVEncH265VProfile_Main_420_10.0
    } else {
        eAVEncAV1VProfile_Main_420_10.0
    };
    out.SetUINT32(&MF_MT_MPEG2_PROFILE, profile as u32)?;
    if hdr {
        out.SetUINT32(&MF_MT_VIDEO_PRIMARIES, MFVideoPrimaries_BT2020.0 as u32)?;
        out.SetUINT32(&MF_MT_TRANSFER_FUNCTION, MFVideoTransFunc_2084.0 as u32)?;
        out.SetUINT32(&MF_MT_YUV_MATRIX, MFVideoTransferMatrix_BT2020_10.0 as u32)?;
    } else {
        out.SetUINT32(&MF_MT_VIDEO_PRIMARIES, MFVideoPrimaries_BT709.0 as u32)?;
        out.SetUINT32(&MF_MT_TRANSFER_FUNCTION, MFVideoTransFunc_709.0 as u32)?;
        out.SetUINT32(&MF_MT_YUV_MATRIX, MFVideoTransferMatrix_BT709.0 as u32)?;
    }
    out.SetUINT32(&MF_MT_VIDEO_NOMINAL_RANGE, MFNominalRange_16_235.0 as u32)?;
    mft.SetOutputType(0, &out, 0)?;

    // Encoder tuning for a live stream.
    if let Ok(api) = mft.cast::<ICodecAPI>() {
        let _ = api.SetValue(&CODECAPI_AVLowLatencyMode, &var_u32(1));
        let _ = api.SetValue(
            &CODECAPI_AVEncCommonRateControlMode,
            &var_u32(eAVEncCommonRateControlMode_LowDelayVBR.0 as u32),
        );
        let _ = api.SetValue(
            &CODECAPI_AVEncCommonMeanBitRate,
            &var_u32(o.bitrate_kbps * 1000),
        );
    }

    // Input: pick the P010 type the encoder lists, then tag its colour.
    let mut i = 0;
    loop {
        let t = mft.GetInputAvailableType(0, i)?;
        if t.GetGUID(&MF_MT_SUBTYPE)? == MFVideoFormat_P010 {
            t.SetUINT64(&MF_MT_FRAME_SIZE, ((w as u64) << 32) | h as u64)?;
            t.SetUINT64(&MF_MT_FRAME_RATE, ((o.fps as u64) << 32) | 1)?;
            t.SetUINT32(&MF_MT_INTERLACE_MODE, MFVideoInterlace_Progressive.0 as u32)?;
            t.SetUINT32(&MF_MT_VIDEO_NOMINAL_RANGE, MFNominalRange_16_235.0 as u32)?;
            if hdr {
                t.SetUINT32(&MF_MT_VIDEO_PRIMARIES, MFVideoPrimaries_BT2020.0 as u32)?;
                t.SetUINT32(&MF_MT_TRANSFER_FUNCTION, MFVideoTransFunc_2084.0 as u32)?;
                t.SetUINT32(&MF_MT_YUV_MATRIX, MFVideoTransferMatrix_BT2020_10.0 as u32)?;
            } else {
                t.SetUINT32(&MF_MT_VIDEO_PRIMARIES, MFVideoPrimaries_BT709.0 as u32)?;
                t.SetUINT32(&MF_MT_TRANSFER_FUNCTION, MFVideoTransFunc_709.0 as u32)?;
                t.SetUINT32(&MF_MT_YUV_MATRIX, MFVideoTransferMatrix_BT709.0 as u32)?;
            }
            mft.SetInputType(0, &t, 0)?;
            return Ok(());
        }
        i += 1;
    }
}

/// A VT_UI4 VARIANT for ICodecAPI::SetValue (the windows crate has no safe constructor).
fn var_u32(v: u32) -> VARIANT {
    VARIANT {
        Anonymous: VARIANT_0 {
            Anonymous: ManuallyDrop::new(VARIANT_0_0 {
                vt: VT_UI4,
                wReserved1: 0,
                wReserved2: 0,
                wReserved3: 0,
                Anonymous: VARIANT_0_0_0 { ulVal: v },
            }),
        },
    }
}

trait Ctx<T> {
    fn ctx(self, what: &str) -> Result<T>;
}
impl<T> Ctx<T> for Result<T> {
    fn ctx(self, what: &str) -> Result<T> {
        self.inspect_err(|e| eprintln!("step failed: {what}: {e}"))
    }
}
