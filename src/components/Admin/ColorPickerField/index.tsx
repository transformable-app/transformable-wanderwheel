'use client'

import {
  FieldDescription,
  FieldError,
  FieldLabel,
  RenderCustomComponent,
  useField,
  withCondition,
} from '@payloadcms/ui'
import type { TextFieldClientComponent } from 'payload'
import React, { useRef, useState } from 'react'
import { HexColorPicker } from 'react-colorful'

import './index.scss'

const baseClass = 'color'

type ColorPickerFieldProps = React.ComponentProps<TextFieldClientComponent> & {
  colors?: string[]
}

const ColorPickerField: TextFieldClientComponent = (props) => {
  const {
    colors,
    field,
    field: { admin: { className, description, placeholder, rtl } = {}, label, required },
    path,
    readOnly,
  } = props as ColorPickerFieldProps

  const [fieldIsFocused, setFieldIsFocused] = useState(false)
  const lastValueRef = useRef<string | undefined>(undefined)

  const {
    customComponents: { AfterInput, BeforeInput, Description, Error, Label } = {},
    setValue,
    showError,
    value,
  } = useField({
    path,
  })

  const stringValue = typeof value === 'string' ? value : ''
  const placeholderText = typeof placeholder === 'string' ? placeholder : undefined

  const handleInputChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    let nextValue = event.target.value
    if (!nextValue.startsWith('#')) {
      nextValue = `#${nextValue}`
    }
    nextValue = nextValue.replace(/[^a-f0-9#]/gi, '').slice(0, 7)

    if (lastValueRef.current !== nextValue) {
      lastValueRef.current = nextValue
      setValue(nextValue)
    }
  }

  const setColorValue = (nextValue: string) => {
    if (nextValue !== stringValue) {
      lastValueRef.current = nextValue
      setValue(nextValue)
    }
  }

  const preview = (
    <div
      className={`${baseClass}__color-preview`}
      style={{
        background: stringValue.length > 1 ? stringValue : '#fff',
      }}
    />
  )

  return (
    <div
      className={[
        'field-type',
        baseClass,
        className,
        showError && 'error',
        readOnly && 'read-only',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <RenderCustomComponent
        CustomComponent={Label}
        Fallback={<FieldLabel label={label} path={path} required={required} />}
      />
      <div className="field-type__wrap">
        <RenderCustomComponent
          CustomComponent={Error}
          Fallback={<FieldError path={path} showError={Boolean(showError)} />}
        />
        {BeforeInput}
        <div
          className={`${baseClass}__input-container`}
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
              setFieldIsFocused(false)
            }
          }}
          onFocus={() => setFieldIsFocused(true)}
        >
          {!rtl ? preview : null}
          <input
            data-rtl={rtl}
            disabled={readOnly}
            id={`field-${path.replace(/\./g, '__')}`}
            name={path}
            onChange={handleInputChange}
            placeholder={placeholderText}
            type="text"
            value={stringValue}
          />
          {rtl ? preview : null}
          <div
            className={[
              `${baseClass}__color-picker-modal`,
              rtl ? `${baseClass}__color-picker-modal--rtl` : '',
              fieldIsFocused ? `${baseClass}__color-picker-modal--focused` : '',
            ]
              .filter(Boolean)
              .join(' ')}
          >
            {colors && colors.length > 0 ? (
              <div className={`${baseClass}__color-picker-modal__predefined-colors`}>
                {colors.map((color, index) => (
                  <button
                    className={`${baseClass}__color-picker-modal__button`}
                    key={`${color}-${index}`}
                    onClick={() => setColorValue(color)}
                    type="button"
                  >
                    <span
                      className={`${baseClass}__color-picker-modal__button__color`}
                      style={{ background: color }}
                    />
                  </button>
                ))}
              </div>
            ) : null}
            <HexColorPicker color={stringValue || '#000000'} onChange={setColorValue} />
          </div>
        </div>
        {AfterInput}
        <RenderCustomComponent
          CustomComponent={Description}
          Fallback={<FieldDescription description={description} path={path} />}
        />
      </div>
    </div>
  )
}

export const ColorPickerFieldComponent = withCondition(ColorPickerField)
