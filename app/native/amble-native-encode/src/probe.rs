use windows::core::GUID;
use windows::Win32::Media::MediaFoundation::*;
use windows::Win32::System::Com::{CoInitializeEx, CoTaskMemFree, COINIT_MULTITHREADED};

fn name_of(guid: &GUID) -> String {
    let known: [(GUID, &str); 6] = [
        (MFVideoFormat_NV12, "NV12"),
        (MFVideoFormat_P010, "P010"),
        (MFVideoFormat_ARGB32, "ARGB32"),
        (MFVideoFormat_RGB32, "RGB32"),
        (MFVideoFormat_HEVC, "HEVC"),
        (MFVideoFormat_AV1, "AV1"),
    ];
    for (g, n) in known {
        if g == *guid {
            return n.to_string();
        }
    }
    format!("{guid:?}")
}

pub fn run() -> windows::core::Result<()> {
    unsafe {
        CoInitializeEx(None, COINIT_MULTITHREADED).ok()?;
        MFStartup(MF_VERSION, MFSTARTUP_FULL)?;
        for (label, subtype) in [
            ("H264", MFVideoFormat_H264),
            ("HEVC", MFVideoFormat_HEVC),
            ("AV1", MFVideoFormat_AV1),
        ] {
            let out = MFT_REGISTER_TYPE_INFO {
                guidMajorType: MFMediaType_Video,
                guidSubtype: subtype,
            };
            let mut list: *mut Option<IMFActivate> = std::ptr::null_mut();
            let mut count = 0u32;
            MFTEnumEx(
                MFT_CATEGORY_VIDEO_ENCODER,
                MFT_ENUM_FLAG_HARDWARE | MFT_ENUM_FLAG_SORTANDFILTER,
                None,
                Some(&out),
                &mut list,
                &mut count,
            )?;
            println!("{label}: {count} hardware encoder(s)");
            let activates = std::slice::from_raw_parts(list, count as usize);
            for act in activates.iter().flatten() {
                let mut buf = windows::core::PWSTR::null();
                let mut len = 0u32;
                let name = if act
                    .GetAllocatedString(&MFT_FRIENDLY_NAME_Attribute, &mut buf, &mut len)
                    .is_ok()
                {
                    let s = buf.to_string().unwrap_or_default();
                    CoTaskMemFree(Some(buf.0 as _));
                    s
                } else {
                    "?".into()
                };
                println!("  - {name}");
                match act.ActivateObject::<IMFTransform>() {
                    Err(e) => println!("    activate failed: {e}"),
                    Ok(mft) => {
                        if let Ok(attrs) = mft.GetAttributes() {
                            let _ = attrs.SetUINT32(&MF_TRANSFORM_ASYNC_UNLOCK, 1);
                        }
                        // Output type first: many hardware encoders list inputs only after it.
                        if let Ok(t) = MFCreateMediaType() {
                            let _ = t.SetGUID(&MF_MT_MAJOR_TYPE, &MFMediaType_Video);
                            let _ = t.SetGUID(&MF_MT_SUBTYPE, &subtype);
                            let _ = t.SetUINT64(&MF_MT_FRAME_SIZE, (1920u64 << 32) | 1080);
                            let _ = t.SetUINT64(&MF_MT_FRAME_RATE, (60u64 << 32) | 1);
                            let _ = t.SetUINT32(&MF_MT_AVG_BITRATE, 20_000_000);
                            let _ = t.SetUINT32(&MF_MT_INTERLACE_MODE, 2);
                            let r = mft.SetOutputType(0, &t, 0);
                            println!("    SetOutputType: {r:?}");
                        }
                        let mut i = 0;
                        loop {
                            match mft.GetInputAvailableType(0, i) {
                                Ok(t) => {
                                    let sub = t
                                        .GetGUID(&MF_MT_SUBTYPE)
                                        .map(|g| name_of(&g))
                                        .unwrap_or("?".into());
                                    println!("    input[{i}]: {sub}");
                                    i += 1;
                                }
                                Err(e) => {
                                    println!("    input list ended: {e}");
                                    break;
                                }
                            }
                        }
                    }
                }
            }
            CoTaskMemFree(Some(list as _));
        }
        MFShutdown()?;
    }
    let _ = std::any::type_name::<IMFActivate>();
    Ok(())
}
